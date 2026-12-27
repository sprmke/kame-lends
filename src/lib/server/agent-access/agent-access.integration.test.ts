import { createHash, randomBytes } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { Handle, RequestEvent } from "@sveltejs/kit";
import { eq, inArray } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  agentTokens,
  agentWriteEvents,
  debtInterestPeriods,
  debtReceivedPayments,
  debts,
  interestPeriods,
  investors,
  loanGroupLoans,
  loanGroupMembers,
  loanGroups,
  loanInvestors,
  loanPaymentSubmissions,
  loanRequests,
  loans,
  receivedPayments,
  users,
  witnesses,
} from "$lib/server/db/schema";
import { consumeRateLimit } from "$lib/server/rate-limit-store";
import { AGENT_OPERATIONS } from "./registry";
import {
  cleanupLoanFixture,
  createLoanFixture,
  type LoanFixture,
} from "$lib/server/test/loan-fixture";

/**
 * Runs the real server hook in front of the real route handlers, so every
 * refusal is tested where it happens. Only the cookie lookup is replaced:
 * `Cookie: user=<id>` stands for a signed-in browser.
 */
vi.mock("$lib/server/auth", () => ({
  handle: (({ event, resolve }) => {
    const userId = event.request.headers.get("cookie")?.split("user=")[1];
    event.locals.auth = async () =>
      userId ? { user: { id: userId }, expires: "2099-01-01" } : null;
    return resolve(event);
  }) satisfies Handle,
}));

/** Kit's own sequence() needs its server runtime, so chain the hooks here. */
vi.mock("@sveltejs/kit/hooks", () => ({
  sequence:
    (...handlers: Handle[]): Handle =>
    ({ event, resolve }) => {
      const run = (index: number, current: RequestEvent): ReturnType<Handle> =>
        index === handlers.length
          ? resolve(current)
          : handlers[index]({
              event: current,
              resolve: (next) => run(index + 1, next),
            });
      return run(0, event);
    },
}));

type Handler = (event: RequestEvent) => Promise<Response>;
const modules = import.meta.glob<Record<string, Handler>>(
  "/src/routes/api/**/+server.ts",
);
const routes = Object.keys(modules)
  .map((file) => {
    const id = file.slice("/src/routes".length, -"/+server.ts".length);
    const names = [...id.matchAll(/\[(\w+)\]/g)].map((match) => match[1]);
    const pattern = new RegExp(`^${id.replace(/\[\w+\]/g, "([^/]+)")}$`);
    return { file, id, names, pattern };
  })
  .sort((a, b) => a.names.length - b.names.length);

interface CallOptions {
  token?: string;
  cookie?: string;
  body?: unknown;
  origin?: string;
}

async function call(method: string, path: string, options: CallOptions = {}) {
  const { handle } = await import("../../../hooks.server");
  const url = new URL(path, "http://localhost:3200");
  const route = routes.find((row) => row.pattern.test(url.pathname));
  const values = route?.pattern.exec(url.pathname)?.slice(1) ?? [];
  const headers = new Headers();
  if (options.token) headers.set("authorization", `Bearer ${options.token}`);
  if (options.cookie) headers.set("cookie", `user=${options.cookie}`);
  if (options.origin) headers.set("origin", options.origin);
  if (options.body !== undefined)
    headers.set("content-type", "application/json");
  const event = {
    url,
    params: Object.fromEntries(
      (route?.names ?? []).map((name, index) => [name, values[index]]),
    ),
    route: { id: route?.id ?? (path.startsWith("/api") ? null : path) },
    request: new Request(url, {
      method,
      headers,
      body:
        options.body === undefined ? undefined : JSON.stringify(options.body),
    }),
    locals: {},
    getClientAddress: () => "127.0.0.1",
  } as unknown as RequestEvent;

  return handle({
    event,
    resolve: async (current) => {
      if (!route) return new Response("page", { status: 200 });
      const handler = (await modules[route.file]())[method];
      return handler
        ? handler(current)
        : new Response("Method not allowed", { status: 405 });
    },
  });
}

/** Hooks throw redirects for pages; report them as a status and location. */
async function callPage(path: string, options: CallOptions) {
  try {
    return { status: (await call("GET", path, options)).status };
  } catch (thrown) {
    return thrown as { status: number; location: string };
  }
}

async function insertToken(
  userId: string,
  overrides: Partial<typeof agentTokens.$inferInsert> = {},
) {
  const token = `kame_agt_${randomBytes(32).toString("base64url")}`;
  const [row] = await db
    .insert(agentTokens)
    .values({
      userId,
      name: "Test",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      tokenPrefix: token.slice(0, 15),
      scopes: "read write",
      expiresAt: new Date(Date.now() + 86_400_000),
      ...overrides,
    })
    .returning();
  return { token, id: row.id };
}

const RECEIPT = "data:image/png;base64,AAAA";
let mine: LoanFixture;
let theirs: LoanFixture;
let readWrite: { token: string; id: string };
let readOnly: { token: string; id: string };

const paymentBody = (fixture: LoanFixture, amount = 100) => ({
  investorId: fixture.dropInvestorId,
  amount,
  receivedDate: "2026-03-02",
  receiptImageUrl: RECEIPT,
});

beforeAll(async () => {
  mine = await createLoanFixture();
  theirs = await createLoanFixture();
  await db
    .update(investors)
    .set({ investorUserId: mine.ownerId })
    .where(eq(investors.id, theirs.keepInvestorId));
  readWrite = await insertToken(mine.ownerId);
  readOnly = await insertToken(mine.ownerId, { scopes: "read" });
});

afterAll(async () => {
  if (!mine || !theirs) return;
  await db
    .delete(debts)
    .where(inArray(debts.userId, [mine.ownerId, theirs.ownerId]));
  await db
    .delete(witnesses)
    .where(inArray(witnesses.userId, [mine.ownerId, theirs.ownerId]));
  await cleanupLoanFixture(theirs);
  await cleanupLoanFixture(mine);
});

describe("agent token sign-in", () => {
  it("answers 401 without a token", async () => {
    expect((await call("GET", "/api/agent/manifest")).status).toBe(401);
  });

  it("answers 401 for a wrong, malformed, expired or revoked token", async () => {
    const past = new Date(Date.now() - 1000);
    const expired = await insertToken(mine.ownerId, { expiresAt: past });
    const revoked = await insertToken(mine.ownerId, { revokedAt: past });
    for (const token of [
      `kame_agt_${randomBytes(32).toString("base64url")}`,
      "kame_agt_short",
      `${readWrite.token}x`,
      expired.token,
      revoked.token,
    ]) {
      expect((await call("GET", "/api/agent/loans", { token })).status).toBe(
        401,
      );
    }
  });

  it("sends the usual API headers with a refusal", async () => {
    const response = await call("GET", "/api/agent/loans", {
      token: "kame_agt_wrong",
    });
    expect(response.headers.get("cache-control")).toContain("no-store");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
  });

  it("answers 401 for a bad token even with a valid cookie", async () => {
    const cookie = mine.ownerId;
    expect((await call("GET", "/api/loans", { cookie })).status).toBe(200);
    for (const path of ["/api/loans", "/api/health"]) {
      const response = await call("GET", path, {
        cookie,
        token: "kame_agt_wrong",
      });
      expect(response.status, path).toBe(401);
    }
  });

  it("uses the token's user, not the cookie's", async () => {
    const response = await call("GET", "/api/agent/manifest", {
      cookie: theirs.ownerId,
      token: readOnly.token,
    });
    expect((await response.json()).account.id).toBe(mine.ownerId);
  });

  it("ignores the token on a page", async () => {
    const page = await callPage("/dashboard", { token: readWrite.token });
    expect(page).toMatchObject({
      status: 303,
      location: expect.stringContaining("/signin"),
    });
  });

  it("limits receipt uploads per token to 10 a minute", async () => {
    const { token } = await insertToken(mine.ownerId);
    const statuses: number[] = [];
    for (let index = 0; index < 11; index += 1) {
      statuses.push(
        (await call("POST", "/api/storage/upload", { token })).status,
      );
    }
    expect(statuses.slice(0, 10)).not.toContain(429);
    expect(statuses[10]).toBe(429);
    const other = await call("GET", "/api/agent/manifest", { token });
    expect(other.status).toBe(200);
  });

  it("limits requests per token", async () => {
    const { token } = await insertToken(mine.ownerId);
    const statuses: number[] = [];
    for (let index = 0; index < 121; index += 1) {
      statuses.push(
        (await call("GET", "/api/agent/manifest", { token })).status,
      );
    }
    expect(statuses.slice(0, 120).every((status) => status === 200)).toBe(true);
    expect(statuses[120]).toBe(429);
  });
});

describe("agent operations are default deny", () => {
  it("answers 403 for a route that is not listed", async () => {
    for (const [method, path] of [
      ["GET", "/api/loans"],
      ["GET", "/api/backup"],
      ["GET", "/api/export/loans"],
      ["GET", `/api/investors/${mine.keepInvestorId}`],
      ["GET", "/api/health"],
      ["PUT", "/api/push/preferences"],
      ["HEAD", "/api/agent/loans"],
      ["GET", "/api/does-not-exist"],
    ]) {
      const response = await call(method, path, { token: readWrite.token });
      expect(response.status, `${method} ${path}`).toBe(403);
    }
  });

  it("logs a refused write to a route that is not listed", async () => {
    const { token, id } = await insertToken(mine.ownerId);
    await call("GET", "/api/backup", { token });
    await call("PUT", "/api/push/preferences", { token, body: {} });
    await call("DELETE", "/api/does-not-exist", { token });
    const events = await db.query.agentWriteEvents.findMany({
      where: eq(agentWriteEvents.tokenId, id),
      orderBy: (table, { asc }) => [asc(table.id)],
    });
    expect(
      events.map(({ operation, path, status }) => [operation, path, status]),
    ).toEqual([
      ["unlisted", "/api/push/preferences", 403],
      ["unlisted", "/api/does-not-exist", 403],
    ]);
  });

  it("answers 403 for a write with a read token, and writes nothing", async () => {
    const response = await call(
      "POST",
      `/api/loans/${mine.loanId}/received-payments`,
      { token: readOnly.token, body: paymentBody(mine) },
    );
    expect(response.status).toBe(403);
    const rows = await db.query.receivedPayments.findMany({
      where: eq(receivedPayments.loanInvestorId, mine.dropAllocationId),
    });
    expect(rows).toEqual([]);
  });

  it("answers 403 when a token lists, creates or revokes tokens", async () => {
    const { token } = readWrite;
    const body = { name: "Child", scopes: "read write", expiresInDays: 30 };
    const statuses = [
      await call("GET", "/api/agent/tokens", { token }),
      await call("POST", "/api/agent/tokens", { token, body }),
      await call("DELETE", `/api/agent/tokens/${readOnly.id}`, { token }),
    ].map((response) => response.status);
    expect(statuses).toEqual([403, 403, 403]);
  });

  it("lists every operation with a real route and handler", async () => {
    const response = await call("GET", "/api/agent/manifest", {
      token: readWrite.token,
    });
    const manifest = await response.json();
    expect(manifest).toMatchObject({
      app: "kame-lends",
      scopes: "read write",
      account: { id: mine.ownerId },
    });
    for (const operation of manifest.operations) {
      const id = operation.path.replace(/\{(\w+)\}/g, "[$1]");
      const route = routes.find((row) => row.id === id);
      expect(route, operation.id).toBeDefined();
      expect(
        (await modules[route!.file]())[operation.method],
        operation.id,
      ).toBeTypeOf("function");
    }
    const ids = manifest.operations.map((row: { id: string }) => row.id);
    expect(new Set(ids).size).toBe(ids.length);
  });
});

describe("agent operations stay on the user's own data", () => {
  const writes = (fixture: LoanFixture): Array<[string, string, unknown]> => [
    ["GET", `/api/loans/${fixture.loanId}`, undefined],
    ["DELETE", `/api/loans/${fixture.loanId}`, undefined],
    [
      "PATCH",
      `/api/loans/${fixture.loanId}/status`,
      { status: "Completed", reason: "x" },
    ],
    [
      "POST",
      `/api/loans/${fixture.loanId}/received-payments`,
      paymentBody(fixture),
    ],
    [
      "PATCH",
      `/api/received-payments/${fixture.keepPaymentId}`,
      { amount: 1, receivedDate: "2026-03-01" },
    ],
    ["DELETE", `/api/received-payments/${fixture.keepPaymentId}`, undefined],
    [
      "PATCH",
      `/api/interest-periods/${fixture.keepPeriodId}`,
      { status: "Overdue" },
    ],
  ];

  it("answers 404 for another user's loan, even as its investor", async () => {
    const asInvestor = await call("GET", `/api/loans/${theirs.loanId}`, {
      cookie: mine.ownerId,
    });
    expect(asInvestor.status).toBe(200);
    for (const [method, path, body] of writes(theirs)) {
      const response = await call(method, path, {
        token: readWrite.token,
        body,
      });
      expect(response.status, `${method} ${path}`).toBe(404);
    }
  });

  it("answers 404 for every operation on another user's record", async () => {
    const owner = theirs.ownerId;
    const date = new Date("2026-05-31");
    const [debt] = await db
      .insert(debts)
      .values({
        userId: owner,
        investorId: theirs.keepInvestorId,
        name: "Theirs",
        amount: "1000",
        date,
        interestRate: "5",
      })
      .returning();
    const [debtPeriod] = await db
      .insert(debtInterestPeriods)
      .values({
        debtId: debt.id,
        periodNumber: 1,
        dueDate: date,
        expectedInstallment: "100",
      })
      .returning();
    const [debtPayment] = await db
      .insert(debtReceivedPayments)
      .values({
        debtInterestPeriodId: debtPeriod.id,
        amount: "100",
        receivedDate: date,
      })
      .returning();
    const [submission] = await db
      .insert(loanPaymentSubmissions)
      .values({
        loanId: theirs.loanId,
        submittedByUserId: mine.ownerId,
        amount: "100",
        paidDate: date,
        purpose: "next_due",
        outstandingAtSubmit: "100",
      })
      .returning();
    const [request] = await db
      .insert(loanRequests)
      .values({
        workspaceOwnerUserId: owner,
        requesterUserId: mine.ownerId,
        loanName: "Theirs",
        type: "Agent",
        dueDate: date,
        requestedAmount: "100",
      })
      .returning();
    const recordIds: Record<string, number> = {
      loans: theirs.loanId,
      "received-payments": theirs.keepPaymentId,
      "interest-periods": theirs.keepPeriodId,
      "payment-submissions": submission.id,
      "loan-requests": request.id,
      debts: debt.id,
      "debt-interest-periods": debtPeriod.id,
      "debt-received-payments": debtPayment.id,
    };
    const byId = AGENT_OPERATIONS.filter((row) => row.route.includes("[id]"));
    expect(byId.length).toBeGreaterThan(20);
    for (const { id, method, route } of byId) {
      const kind = route.replace("/api/agent/", "/api/").split("/")[2];
      const path = route.replace("[id]", String(recordIds[kind]));
      const response = await call(method, path, {
        token: readWrite.token,
        body: method === "GET" || method === "DELETE" ? undefined : {},
      });
      expect(response.status, id).toBe(404);
    }
    for (const path of ["payment-submissions?status=all", "loan-requests"]) {
      const response = await call("GET", `/api/agent/${path}`, {
        token: readOnly.token,
      });
      expect(Object.values(await response.json()), path).toEqual([[]]);
    }
  });

  it("answers 404 for a deleted loan", async () => {
    const extra = await createLoanFixture();
    const { token } = await insertToken(extra.ownerId);
    await db
      .update(loans)
      .set({ deletedAt: new Date() })
      .where(eq(loans.id, extra.loanId));
    for (const [method, path, body] of writes(extra)) {
      const response = await call(method, path, { token, body });
      expect(response.status, `${method} ${path}`).toBe(404);
    }
    const list = await call("GET", "/api/agent/loans", { token });
    expect((await list.json()).loans).toEqual([]);
    await cleanupLoanFixture(extra);
  });

  it("leaves loans where the user is only an investor out of every read", async () => {
    const { token } = readOnly;
    const read = async (path: string) => {
      const response = await call("GET", path, { token });
      expect(response.status, path).toBe(200);
      return response.json();
    };
    const list = await read("/api/agent/loans");
    expect(list.loans.map((loan: { id: number }) => loan.id)).toEqual([
      mine.loanId,
    ]);
    const summary = await read("/api/agent/summary");
    expect(summary.loans_active).toBe(1);
    expect(summary.principal_out).toBe(150_000);
    expect((await read("/api/agent/portfolio")).loans).toBe(1);

    const contacts = await read("/api/agent/contacts?kind=investor");
    expect(
      contacts.contacts.map((row: { id: number }) => row.id).sort(),
    ).toEqual([mine.keepInvestorId, mine.dropInvestorId].sort());
  });

  it("refuses a bank loan on another user's investor", async () => {
    const body = {
      investorId: theirs.dropInvestorId,
      name: "Bank loan",
      amount: 1000,
      date: "2026-01-31",
      interestRate: 5,
      interestInterval: "Monthly",
    };
    const { token } = readWrite;
    const refused = await call("POST", "/api/debts", { token, body });
    expect(refused.status).toBe(404);

    const created = await call("POST", "/api/debts", {
      token,
      body: { ...body, investorId: mine.keepInvestorId },
    });
    expect(created.status).toBe(201);
    const { id } = await created.json();
    const moved = await call("PUT", `/api/debts/${id}`, { token, body });
    expect(moved.status).toBe(404);
  });

  it("shows only the user's own bank loans", async () => {
    const [linked] = await db
      .insert(debts)
      .values({
        userId: theirs.ownerId,
        investorId: theirs.keepInvestorId,
        name: "Not mine",
        amount: "1000",
        date: new Date("2026-01-31"),
        interestRate: "5",
      })
      .returning();
    const { token } = readOnly;
    const list = await (
      await call("GET", "/api/agent/debts", { token })
    ).json();
    expect(list.debts.map((row: { id: number }) => row.id)).not.toContain(
      linked.id,
    );
    const one = await call("GET", `/api/agent/debts/${linked.id}`, { token });
    expect(one.status).toBe(404);
  });

  /** The fixture's period is fully paid, and a paid period takes no more. */
  const leaveInterestToPay = () =>
    db
      .update(interestPeriods)
      .set({ interestRate: "6" })
      .where(eq(interestPeriods.id, mine.keepPeriodId));

  it("refuses a payment split on another user's interest period", async () => {
    await leaveInterestToPay();
    const [submission] = await db
      .insert(loanPaymentSubmissions)
      .values({
        loanId: mine.loanId,
        submittedByUserId: theirs.ownerId,
        amount: "100",
        paidDate: new Date("2026-03-01"),
        purpose: "next_due",
        outstandingAtSubmit: "100",
      })
      .returning();
    const confirm = (interestPeriodId: number) =>
      call("POST", `/api/payment-submissions/${submission.id}/confirm`, {
        token: readWrite.token,
        body: {
          version: submission.version,
          split: [
            {
              loanInvestorId: mine.keepAllocationId,
              interestPeriodId,
              amount: 100,
            },
          ],
        },
      });
    const refused = await confirm(theirs.keepPeriodId);
    expect(refused.status).toBe(400);
    const saved = () =>
      db.query.receivedPayments.findMany({
        where: eq(receivedPayments.sourceSubmissionId, submission.id),
      });
    expect(await saved()).toEqual([]);

    expect((await confirm(mine.keepPeriodId)).status).toBe(200);
    expect((await saved()).map((row) => row.interestPeriodId)).toEqual([
      mine.keepPeriodId,
    ]);
  });

  it("accepts a split on another share of the same investor, not another investor's", async () => {
    await leaveInterestToPay();
    // As the app proposes it when an investor's first share has no periods.
    const [secondShare] = await db
      .insert(loanInvestors)
      .values({
        loanId: mine.loanId,
        investorId: mine.keepInvestorId,
        amount: "1000",
        interestRate: "0",
        sentDate: new Date("2026-02-01"),
      })
      .returning();
    const [submission] = await db
      .insert(loanPaymentSubmissions)
      .values({
        loanId: mine.loanId,
        submittedByUserId: theirs.ownerId,
        amount: "100",
        paidDate: new Date("2026-03-01"),
        purpose: "next_due",
        outstandingAtSubmit: "100",
      })
      .returning();
    const confirm = async (loanInvestorId: number) =>
      (
        await call(
          "POST",
          `/api/payment-submissions/${submission.id}/confirm`,
          {
            token: readWrite.token,
            body: {
              version: submission.version,
              split: [
                {
                  loanInvestorId,
                  interestPeriodId: mine.keepPeriodId,
                  amount: 100,
                },
              ],
            },
          },
        )
      ).status;
    try {
      expect(await confirm(mine.dropAllocationId)).toBe(400);
      const setDeleted = (deletedAt: Date | null) =>
        db
          .update(loanInvestors)
          .set({ deletedAt })
          .where(eq(loanInvestors.id, secondShare.id));
      await setDeleted(new Date());
      expect(await confirm(secondShare.id)).toBe(400);
      await setDeleted(null);
      expect(await confirm(secondShare.id)).toBe(200);
    } finally {
      await db
        .delete(loanInvestors)
        .where(eq(loanInvestors.id, secondShare.id));
    }
  });

  it("counts requests that arrive at the same moment", async () => {
    const decisions = await Promise.all(
      Array.from({ length: 12 }, () =>
        consumeRateLimit(`agent:${readWrite.id}:burst`, 5),
      ),
    );
    expect(decisions.filter((decision) => decision.allowed)).toHaveLength(5);
  });

  it("refuses contract details, which can point at another user's witness", async () => {
    const [witness] = await db
      .insert(witnesses)
      .values({ userId: theirs.ownerId, name: "Their witness" })
      .returning();
    const response = await call("POST", "/api/loans", {
      token: readWrite.token,
      body: {
        loanData: {
          loanName: "Agent loan",
          type: "Agent",
          dueDate: "2027-01-31",
        },
        investorData: [
          {
            investorId: mine.keepInvestorId,
            amount: 100,
            sentDate: "2026-01-31",
            receiptImageUrl: RECEIPT,
          },
        ],
        contractCustomization: { witness1Id: witness.id },
      },
    });
    expect(response.status).toBe(400);
    const owned = await db.query.loans.findMany({
      where: eq(loans.userId, mine.ownerId),
    });
    expect(owned.map((loan) => loan.id)).toEqual([mine.loanId]);
  });
});

describe("agent loans and groups", () => {
  const loanBody = (groupIds: number[]) => ({
    loanData: { loanName: "Agent loan", type: "Agent", dueDate: "2027-01-31" },
    investorData: [
      {
        investorId: mine.keepInvestorId,
        amount: 100,
        sentDate: "2026-01-31",
        receiptImageUrl: RECEIPT,
      },
    ],
    groupIds,
  });

  it("never adds a new loan to a group another user created", async () => {
    const [own, shared] = await db
      .insert(loanGroups)
      .values([
        { creatorUserId: mine.ownerId, name: "Own" },
        { creatorUserId: theirs.ownerId, name: "Shared" },
      ])
      .returning();
    await db
      .insert(loanGroupMembers)
      .values({ groupId: shared.id, userId: mine.ownerId });
    const created: number[] = [];
    for (const groupIds of [[shared.id], [own.id]]) {
      const response = await call("POST", "/api/loans", {
        token: readWrite.token,
        body: loanBody(groupIds),
      });
      expect(response.status).toBe(201);
      created.push((await response.json()).id);
    }
    const links = await db.query.loanGroupLoans.findMany({
      where: inArray(loanGroupLoans.groupId, [own.id, shared.id]),
    });
    expect(links.map(({ groupId, loanId }) => [groupId, loanId])).toEqual([
      [own.id, created[1]],
    ]);
    await db.delete(loans).where(inArray(loans.id, created));
    await db
      .delete(loanGroups)
      .where(inArray(loanGroups.id, [own.id, shared.id]));
  });

  it("answers 404 for a payment on an allocation that was removed", async () => {
    const extra = await createLoanFixture();
    const { token } = await insertToken(extra.ownerId);
    const [payment] = await db
      .insert(receivedPayments)
      .values({
        loanInvestorId: extra.dropAllocationId,
        amount: "10.00",
        receivedDate: new Date("2026-03-02"),
      })
      .returning();
    await db
      .update(loanInvestors)
      .set({ deletedAt: new Date() })
      .where(eq(loanInvestors.id, extra.dropAllocationId));
    const response = await call(
      "DELETE",
      `/api/received-payments/${payment.id}`,
      { token },
    );
    expect(response.status).toBe(404);
    await cleanupLoanFixture(extra);
  });
});

describe("agent work on the user's own loan", () => {
  it("reads it, records a payment without an Origin check, and audits the write", async () => {
    const { token, id } = await insertToken(mine.ownerId);
    const read = await call("GET", `/api/loans/${mine.loanId}`, { token });
    expect((await read.json()).id).toBe(mine.loanId);

    const path = `/api/loans/${mine.loanId}/received-payments`;
    const cross = await call("POST", path, {
      cookie: mine.ownerId,
      origin: "https://elsewhere.test",
      body: paymentBody(mine),
    });
    expect(cross.status).toBe(403);

    const write = await call("POST", `${path}?note=secret`, {
      token,
      origin: "https://elsewhere.test",
      body: paymentBody(mine, 250),
    });
    expect(write.status).toBe(201);

    const refused = await call(
      "POST",
      `/api/loans/${theirs.loanId}/received-payments`,
      { token, body: paymentBody(theirs) },
    );
    expect(refused.status).toBe(404);

    const saved = await db.query.receivedPayments.findMany({
      where: eq(receivedPayments.loanInvestorId, mine.dropAllocationId),
    });
    expect(saved.map((row) => row.amount)).toEqual(["250.00"]);

    const events = await db.query.agentWriteEvents.findMany({
      where: eq(agentWriteEvents.tokenId, id),
      orderBy: (table, { asc }) => [asc(table.id)],
    });
    expect(
      events.map(({ operation, path, status }) => ({
        operation,
        path,
        status,
      })),
    ).toEqual([
      { operation: "payments.record", path, status: 201 },
      {
        operation: "payments.record",
        path: `/api/loans/${theirs.loanId}/received-payments`,
        status: 404,
      },
    ]);
    const row = await db.query.agentTokens.findFirst({
      where: eq(agentTokens.id, id),
    });
    expect(row?.lastUsedAt).toBeInstanceOf(Date);
  });

  it("gives the principal's date when all interest is paid", async () => {
    const extra = await createLoanFixture();
    const { token } = await insertToken(extra.ownerId);
    await db
      .update(loanInvestors)
      .set({ deletedAt: new Date() })
      .where(eq(loanInvestors.id, extra.dropAllocationId));
    const { loans: rows } = await (
      await call("GET", "/api/agent/loans", { token })
    ).json();
    expect(rows).toHaveLength(1);
    expect(rows[0].balance).toBe(100_000);
    expect(rows[0].nextDueDate).toBe("2027-06-30");
    await cleanupLoanFixture(extra);
  });

  it("gives a bank loan period the status it has today", async () => {
    const [debt] = await db
      .insert(debts)
      .values({
        userId: mine.ownerId,
        investorId: mine.keepInvestorId,
        name: "Late",
        amount: "1000",
        date: new Date("2026-01-01"),
        interestRate: "5",
      })
      .returning();
    const periods = await db
      .insert(debtInterestPeriods)
      .values(
        [1, 2, 3].map((periodNumber) => ({
          debtId: debt.id,
          periodNumber,
          dueDate: new Date(`2026-0${periodNumber}-01`),
          expectedInstallment: "100",
        })),
      )
      .returning();
    await db.insert(debtReceivedPayments).values(
      [
        { debtInterestPeriodId: periods[1].id, amount: "40" },
        { debtInterestPeriodId: periods[2].id, amount: "100" },
      ].map((row) => ({ ...row, receivedDate: new Date("2026-03-01") })),
    );
    const body = await (
      await call("GET", `/api/agent/debts/${debt.id}`, {
        token: readOnly.token,
      })
    ).json();
    expect(body.periods.map((row: { status: string }) => row.status)).toEqual([
      "Overdue",
      "Incomplete",
      "Completed",
    ]);
  });

  it("does not count money that was not sent, or an allocation that was removed", async () => {
    const extra = await createLoanFixture();
    const { token } = await insertToken(extra.ownerId);
    const principalOut = async () => {
      const response = await call("GET", "/api/agent/summary", { token });
      return (await response.json()).principal_out;
    };
    expect(await principalOut()).toBe(150_000);
    await db
      .update(loanInvestors)
      .set({ isPaid: false })
      .where(eq(loanInvestors.id, extra.keepAllocationId));
    expect(await principalOut()).toBe(50_000);
    await db
      .update(loanInvestors)
      .set({ deletedAt: new Date() })
      .where(eq(loanInvestors.id, extra.dropAllocationId));
    expect(await principalOut()).toBe(0);
    await cleanupLoanFixture(extra);
  });
});

describe("managing tokens in the browser", () => {
  it("shows the token once, stores only its hash, and revokes it", async () => {
    const cookie = mine.ownerId;
    const created = await call("POST", "/api/agent/tokens", {
      cookie,
      body: { name: "Laptop" },
    });
    expect(created.status).toBe(201);
    const { token, id, scopes, expiresAt } = await created.json();
    expect(token).toMatch(/^kame_agt_[A-Za-z0-9_-]{43}$/);
    expect(scopes).toBe("read");
    const days = (Date.parse(expiresAt) - Date.now()) / 86_400_000;
    expect(Math.round(days)).toBe(180);

    const stored = await db.query.agentTokens.findFirst({
      where: eq(agentTokens.id, id),
    });
    expect(stored?.tokenHash).toBe(
      createHash("sha256").update(token).digest("hex"),
    );
    expect(JSON.stringify(stored)).not.toContain(token);
    const listed = await call("GET", "/api/agent/tokens", { cookie });
    const text = await listed.text();
    expect(text).toContain("Laptop");
    expect(text).not.toContain(token);
    expect(text).not.toContain(stored!.tokenHash);

    expect((await call("GET", "/api/agent/summary", { token })).status).toBe(
      200,
    );
    const path = `/api/agent/tokens/${id}`;
    const stranger = await call("DELETE", path, { cookie: theirs.ownerId });
    expect(stranger.status).toBe(404);
    expect((await call("DELETE", path, { cookie })).status).toBe(200);
    expect((await call("GET", "/api/agent/summary", { token })).status).toBe(
      401,
    );
  });

  it("keeps the limit when many tokens are asked for at once", async () => {
    const answers = await Promise.all(
      Array.from({ length: 15 }, (_, index) =>
        call("POST", "/api/agent/tokens", {
          cookie: theirs.ownerId,
          body: { name: `Token ${index}` },
        }),
      ),
    );
    const statuses = answers.map((answer) => answer.status).sort();
    expect(statuses.filter((status) => status === 201)).toHaveLength(10);
    expect(statuses.filter((status) => status === 409)).toHaveLength(5);
  });

  it("refuses an expiry over a year and an unknown scope", async () => {
    for (const body of [
      { name: "Long", expiresInDays: 366 },
      { name: "Admin", scopes: "admin" },
      { name: " " },
    ]) {
      const response = await call("POST", "/api/agent/tokens", {
        cookie: mine.ownerId,
        body,
      });
      expect(response.status).toBe(400);
    }
  });
});

it("removes a user's tokens and audit rows with the user", async () => {
  const id = `agent-gone-${Date.now()}`;
  await db.insert(users).values({ id, email: `${id}@example.test` });
  const token = await insertToken(id);
  await db
    .insert(agentWriteEvents)
    .values({ tokenId: token.id, operation: "test", path: "/" });
  await db.delete(users).where(eq(users.id, id));
  expect(
    await db.query.agentWriteEvents.findFirst({
      where: eq(agentWriteEvents.tokenId, token.id),
    }),
  ).toBeUndefined();
  expect(
    await db.query.agentTokens.findFirst({
      where: eq(agentTokens.id, token.id),
    }),
  ).toBeUndefined();
});
