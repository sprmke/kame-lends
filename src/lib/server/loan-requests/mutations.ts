import { and, count, eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  loanGroups,
  loanRequests,
  type LoanRequestPayload,
} from "$lib/server/db/schema";
import { canTransition } from "$lib/loan-requests/state";
import {
  firstLoanRequestError,
  loanRequestPayloadSchema,
  loanRequestWriteSchema,
} from "$lib/schemas/loan-request";
import {
  listRequestTargetsForUser,
  type LoanRequestTarget,
} from "$lib/server/loan-requests/access";
import { recordMoneyAudit } from "$lib/server/money-audit";
import { enqueueJob } from "$lib/server/jobs/queue";
import { hasGroupManageAccess } from "$lib/server/group-access";

const MAX_PENDING_PER_WORKSPACE = 5;

function toStoredPayload(
  payload: ReturnType<typeof loanRequestPayloadSchema.parse>,
): LoanRequestPayload {
  return {
    proposedInterestPeriods: (payload.proposedInterestPeriods ?? []).map(
      (period) => ({
        dueDate:
          period.dueDate instanceof Date
            ? period.dueDate.toISOString()
            : String(period.dueDate),
        interestRate: period.interestRate,
        interestType: period.interestType,
      }),
    ),
    preferredInvestorIds: payload.preferredInvestorIds ?? [],
    witnessIds: payload.witnessIds ?? [],
    borrowerMessage: payload.borrowerMessage ?? null,
  };
}

function toFreeLotSqm(value: number | null): number | null {
  if (value == null || !Number.isFinite(value)) return null;
  return Math.trunc(value);
}

export async function createLoanRequest(input: {
  requesterUserId: string;
  body: unknown;
}): Promise<
  | { ok: true; request: typeof loanRequests.$inferSelect }
  | { ok: false; status: number; error: string }
> {
  const parsed = loanRequestWriteSchema.safeParse(input.body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: firstLoanRequestError(parsed.error),
    };
  }

  const data = parsed.data;
  if (data.workspaceOwnerUserId === input.requesterUserId) {
    return {
      ok: false,
      status: 400,
      error: "Use Add loan for your own workspace.",
    };
  }

  const targets = await listRequestTargetsForUser(input.requesterUserId);
  const target = targets.find((row) => {
    if (row.workspaceOwnerUserId !== data.workspaceOwnerUserId) return false;
    if (data.groupId == null) return row.groupId == null;
    return row.groupId === data.groupId;
  });
  if (!target) {
    return {
      ok: false,
      status: 403,
      error: "You cannot request a loan in that workspace.",
    };
  }

  if (data.groupId != null) {
    const group = await db.query.loanGroups.findFirst({
      where: eq(loanGroups.id, data.groupId),
      columns: { id: true, creatorUserId: true },
    });
    if (!group || group.creatorUserId !== data.workspaceOwnerUserId) {
      return {
        ok: false,
        status: 400,
        error: "Invalid group for this request.",
      };
    }
  }

  const pendingCount = await db
    .select({ value: count() })
    .from(loanRequests)
    .where(
      and(
        eq(loanRequests.requesterUserId, input.requesterUserId),
        eq(loanRequests.workspaceOwnerUserId, data.workspaceOwnerUserId),
        eq(loanRequests.status, "pending"),
      ),
    );
  if ((pendingCount[0]?.value ?? 0) >= MAX_PENDING_PER_WORKSPACE) {
    return {
      ok: false,
      status: 429,
      error: `You already have ${MAX_PENDING_PER_WORKSPACE} pending requests for this lender.`,
    };
  }

  const payload = toStoredPayload(
    loanRequestPayloadSchema.parse(data.payload ?? {}),
  );
  const [created] = await db
    .insert(loanRequests)
    .values({
      workspaceOwnerUserId: data.workspaceOwnerUserId,
      requesterUserId: input.requesterUserId,
      groupId: data.groupId,
      borrowerId: target.borrowerId,
      status: "pending",
      loanName: data.loanName,
      type: data.type,
      dueDate: data.dueDate,
      freeLotSqm: toFreeLotSqm(data.freeLotSqm),
      notes: data.notes,
      requestedAmount: String(data.requestedAmount),
      proposedInterestType: data.proposedInterestType,
      proposedInterestRate: String(data.proposedInterestRate),
      payload,
      payloadVersion: 1,
      version: 1,
    })
    .returning();

  await recordMoneyAudit(db, {
    actorUserId: input.requesterUserId,
    entityType: "loan_request",
    entityId: created.id,
    action: "create",
    after: {
      loanName: created.loanName,
      amount: created.requestedAmount,
      workspaceOwnerUserId: created.workspaceOwnerUserId,
    },
  });

  await enqueueJob({
    kind: "loan_request.notify",
    payload: {
      requestId: created.id,
      event: "submitted",
      version: created.version,
      actorUserId: input.requesterUserId,
    },
    dedupeKey: `loan_request:${created.id}:submitted:${created.version}`,
  });

  return { ok: true, request: created };
}

export async function updateLoanRequest(input: {
  requestId: number;
  requesterUserId: string;
  body: unknown;
}): Promise<
  | { ok: true; request: typeof loanRequests.$inferSelect }
  | { ok: false; status: number; error: string }
> {
  const existing = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, input.requestId),
  });
  if (!existing || existing.requesterUserId !== input.requesterUserId) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (!canTransition(existing.status, "edit")) {
    return {
      ok: false,
      status: 409,
      error: "Only pending requests can be edited.",
    };
  }

  const bodyObject =
    input.body && typeof input.body === "object"
      ? (input.body as Record<string, unknown>)
      : {};
  const parsed = loanRequestWriteSchema.safeParse({
    ...bodyObject,
    workspaceOwnerUserId: existing.workspaceOwnerUserId,
    groupId: existing.groupId,
  });
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: firstLoanRequestError(parsed.error),
    };
  }
  if (parsed.data.version != null && parsed.data.version !== existing.version) {
    return {
      ok: false,
      status: 409,
      error: "This request changed, please review again.",
    };
  }

  const payload = toStoredPayload(
    loanRequestPayloadSchema.parse(parsed.data.payload ?? {}),
  );
  const updated = await db
    .update(loanRequests)
    .set({
      loanName: parsed.data.loanName,
      type: parsed.data.type,
      dueDate: parsed.data.dueDate,
      freeLotSqm: toFreeLotSqm(parsed.data.freeLotSqm),
      notes: parsed.data.notes,
      requestedAmount: String(parsed.data.requestedAmount),
      proposedInterestType: parsed.data.proposedInterestType,
      proposedInterestRate: String(parsed.data.proposedInterestRate),
      payload,
      version: existing.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(loanRequests.id, existing.id),
        eq(loanRequests.version, existing.version),
        eq(loanRequests.status, "pending"),
      ),
    )
    .returning();
  if (updated.length === 0) {
    return {
      ok: false,
      status: 409,
      error: "This request changed, please review again.",
    };
  }

  await recordMoneyAudit(db, {
    actorUserId: input.requesterUserId,
    entityType: "loan_request",
    entityId: existing.id,
    action: "update",
    before: { version: existing.version },
    after: { version: updated[0].version },
  });

  return { ok: true, request: updated[0] };
}

export async function withdrawLoanRequest(input: {
  requestId: number;
  requesterUserId: string;
  version: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const existing = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, input.requestId),
  });
  if (!existing || existing.requesterUserId !== input.requesterUserId) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (!canTransition(existing.status, "withdraw")) {
    return {
      ok: false,
      status: 409,
      error: "This request can no longer be withdrawn.",
    };
  }
  if (existing.version !== input.version) {
    return {
      ok: false,
      status: 409,
      error: "This request changed, please review again.",
    };
  }

  const updated = await db
    .update(loanRequests)
    .set({
      status: "withdrawn",
      decidedAt: new Date(),
      decisionReason: "Withdrawn by borrower",
      version: existing.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(loanRequests.id, existing.id),
        eq(loanRequests.version, existing.version),
        eq(loanRequests.status, existing.status),
      ),
    )
    .returning();
  if (updated.length === 0) {
    return {
      ok: false,
      status: 409,
      error: "This request changed, please review again.",
    };
  }
  return { ok: true };
}

export async function withdrawRequestsForDeletedGroup(input: {
  groupId: number;
  actorUserId: string;
}): Promise<number> {
  if (!(await hasGroupManageAccess(input.groupId, input.actorUserId))) {
    return 0;
  }
  const pending = await db.query.loanRequests.findMany({
    where: and(
      eq(loanRequests.groupId, input.groupId),
      eq(loanRequests.status, "pending"),
    ),
  });
  let countWithdrawn = 0;
  for (const row of pending) {
    const updated = await db
      .update(loanRequests)
      .set({
        status: "withdrawn",
        decidedAt: new Date(),
        decisionReason: "Group was deleted",
        version: row.version + 1,
        updatedAt: new Date(),
        groupId: null,
      })
      .where(
        and(
          eq(loanRequests.id, row.id),
          eq(loanRequests.version, row.version),
          eq(loanRequests.status, "pending"),
        ),
      )
      .returning();
    if (updated.length === 0) continue;
    countWithdrawn += 1;
    await enqueueJob({
      kind: "loan_request.notify",
      payload: {
        requestId: row.id,
        event: "withdrawn_group_deleted",
        version: row.version + 1,
        actorUserId: input.actorUserId,
      },
      dedupeKey: `loan_request:${row.id}:withdrawn_group_deleted:${row.version + 1}`,
    });
  }
  return countWithdrawn;
}

export type { LoanRequestTarget };
