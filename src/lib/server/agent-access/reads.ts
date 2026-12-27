/**
 * Reads made for agent tokens. The screens' own lists also include loans the
 * user is only a party to, so these query by owner instead.
 */
import { json, type RequestHandler } from "@sveltejs/kit";
import { and, desc, eq, inArray, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "$lib/server/db";
import {
  borrowers,
  debtReceivedPayments,
  debts,
  investors,
  loanGroups,
  loanPaymentSubmissions,
  loans,
  witnesses,
} from "$lib/server/db/schema";
import { centavosToPesos } from "$lib/money/centavos";
import { LOAN_STATUSES } from "$lib/schemas/loan";
import { listLoanRequestsForUser } from "$lib/server/loan-requests/list";
import { serializeSubmission } from "$lib/server/payment-submissions/helpers";
import { derivePeriodStatus } from "$lib/server/debt-interest-period-sync";
import { notFound } from "$lib/server/route-auth";
import { parseIdParam } from "$lib/server/route-params";
import {
  loadOwnedLoans,
  openDues,
  overdueLoans,
  portfolioTotals,
  summarize,
  upcomingDues,
  type OwnedLoan,
} from "./portfolio";

interface ReadContext<Query> {
  userId: string;
  origin: string;
  id: number | null;
  query: Query;
}

function agentRead<Schema extends z.ZodType>(
  schema: Schema,
  load: (context: ReadContext<z.output<Schema>>) => Promise<object | null>,
): RequestHandler {
  return async ({ locals, params, url }) => {
    const userId = locals.session?.user?.id;
    if (!userId) return json({ error: "Unauthorized" }, { status: 401 });
    const query = schema.safeParse(Object.fromEntries(url.searchParams));
    if (!query.success) {
      const issue = query.error.issues[0];
      return json(
        { error: `${issue.path.join(".")}: ${issue.message}` },
        { status: 400 },
      );
    }
    const result = await load({
      userId,
      origin: url.origin,
      id: parseIdParam(params.id),
      query: query.data,
    });
    return result ? json(result) : notFound();
  };
}

const noQuery = z.object({});

export const duesQuery = z.object({
  kind: z.enum(["upcoming", "overdue"]).default("upcoming"),
  days: z.coerce.number().int().min(1).max(366).default(30),
});

export const loansQuery = z.object({
  status: z.enum(LOAN_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});

export const contactsQuery = z.object({
  kind: z.enum(["investor", "borrower", "witness"]),
  q: z.string().trim().max(100).optional(),
});

export const loanRequestsQuery = z.object({
  status: z.enum(["open", "all"]).default("open"),
});

export const submissionsQuery = z.object({
  status: z.enum(["pending", "all"]).default("pending"),
  loanId: z.coerce.number().int().positive().optional(),
});

function matches(text: string, search: string | undefined): boolean {
  return !search || text.toLowerCase().includes(search.toLowerCase());
}

export const readSummary = agentRead(noQuery, async ({ userId, origin }) =>
  summarize(await loadOwnedLoans(userId), origin),
);

export const readPortfolio = agentRead(noQuery, async ({ userId }) =>
  portfolioTotals(await loadOwnedLoans(userId)),
);

export const readDues = agentRead(
  duesQuery,
  async ({ userId, origin, query }) => {
    const owned = await loadOwnedLoans(userId);
    return {
      currency: "PHP",
      dues:
        query.kind === "overdue"
          ? overdueLoans(owned, origin)
          : upcomingDues(owned, query.days, origin),
    };
  },
);

export const readLoans = agentRead(
  loansQuery,
  async ({ userId, origin, query }) => {
    const owned = await loadOwnedLoans(userId);
    return {
      currency: "PHP",
      loans: owned
        .filter(
          ({ loan, ledger }) =>
            (!query.status || ledger.status === query.status) &&
            matches(`${loan.loanName} ${loan.borrower?.name ?? ""}`, query.q),
        )
        .map(({ loan, ledger }) => ({
          id: loan.id,
          name: loan.loanName,
          type: loan.type,
          status: ledger.status,
          dueDate: ledger.dueDateKey,
          // The ledger's own next date looks at interest only.
          nextDueDate: [...openDues(ledger).keys()].sort()[0] ?? null,
          borrower: loan.borrower,
          principal: centavosToPesos(ledger.principalC),
          interestExpected: centavosToPesos(ledger.interestExpectedC),
          received: centavosToPesos(ledger.receivedC),
          balance: centavosToPesos(ledger.balanceC),
          overdue: centavosToPesos(ledger.overdueC),
          investors: ledger.investors.map((investor) => ({
            id: investor.investorId,
            name: investor.name,
            principal: centavosToPesos(investor.capitalC),
            balance: centavosToPesos(investor.balanceC),
          })),
          url: `${origin}/loans/${loan.id}`,
        })),
    };
  },
);

const contactTables = {
  investor: investors,
  borrower: borrowers,
  witness: witnesses,
};

function contactIdsOf(
  loan: OwnedLoan["loan"],
  kind: keyof typeof contactTables,
): number[] {
  if (kind === "investor")
    return loan.loanInvestors.map((row) => row.investorId);
  if (kind === "witness") return loan.loanWitnesses.map((row) => row.witnessId);
  return loan.borrower ? [loan.borrower.id] : [];
}

export const readContacts = agentRead(
  contactsQuery,
  async ({ userId, query }) => {
    const table = contactTables[query.kind];
    const [rows, owned] = await Promise.all([
      db
        .select({
          id: table.id,
          name: table.name,
          email: table.email,
          contactNumber: table.contactNumber,
          address: table.address,
        })
        .from(table)
        .where(eq(table.userId, userId))
        .orderBy(table.name),
      loadOwnedLoans(userId),
    ]);
    return {
      contacts: rows
        .filter((row) => matches(`${row.name} ${row.email ?? ""}`, query.q))
        .map((row) => ({
          ...row,
          loans: owned
            .filter(({ loan }) =>
              contactIdsOf(loan, query.kind).includes(row.id),
            )
            .map(({ loan }) => ({ id: loan.id, name: loan.loanName })),
        })),
    };
  },
);

function loadOwnedDebts(userId: string, id?: number) {
  return db.query.debts.findMany({
    where: and(
      eq(debts.userId, userId),
      isNull(debts.deletedAt),
      id === undefined ? undefined : eq(debts.id, id),
    ),
    orderBy: [desc(debts.date)],
    with: {
      investor: { columns: { id: true, name: true, userId: true } },
      interestPeriods: {
        orderBy: (table, { asc }) => [asc(table.periodNumber)],
        with: {
          receivedPayments: {
            where: isNull(debtReceivedPayments.deletedAt),
            columns: { id: true, amount: true, receivedDate: true },
          },
        },
      },
    },
  });
}

type OwnedDebt = Awaited<ReturnType<typeof loadOwnedDebts>>[number];

function debtRow(debt: OwnedDebt, userId: string, origin: string) {
  const { investor } = debt;
  return {
    id: debt.id,
    name: debt.name,
    investor:
      investor.userId === userId
        ? { id: investor.id, name: investor.name }
        : null,
    amount: debt.amount,
    date: debt.date,
    interestRate: debt.interestRate,
    interestInterval: debt.interestInterval,
    durationMonths: debt.durationMonths,
    url: `${origin}/debts/${debt.id}`,
  };
}

export const readDebts = agentRead(noQuery, async ({ userId, origin }) => ({
  currency: "PHP",
  debts: (await loadOwnedDebts(userId)).map((debt) =>
    debtRow(debt, userId, origin),
  ),
}));

export const readDebt = agentRead(noQuery, async ({ userId, origin, id }) => {
  if (id === null) return null;
  const [debt] = await loadOwnedDebts(userId, id);
  if (!debt) return null;
  return {
    ...debtRow(debt, userId, origin),
    additionalFees: debt.additionalFees,
    notes: debt.notes,
    periods: debt.interestPeriods.map((period) => ({
      id: period.id,
      periodNumber: period.periodNumber,
      dueDate: period.dueDate,
      expectedInstallment: period.expectedInstallment,
      // The stored one is only refreshed when the app opens the bank loan.
      status: derivePeriodStatus(
        period.receivedPayments.reduce(
          (sum, payment) => sum + Number(payment.amount),
          0,
        ),
        Number(period.expectedInstallment),
        period.dueDate,
      ),
      payments: period.receivedPayments,
    })),
  };
});

export const readGroups = agentRead(noQuery, async ({ userId }) => {
  const rows = await db.query.loanGroups.findMany({
    where: eq(loanGroups.creatorUserId, userId),
    columns: { id: true, name: true, notes: true },
    with: {
      groupLoans: {
        with: {
          loan: {
            columns: {
              id: true,
              loanName: true,
              userId: true,
              deletedAt: true,
            },
          },
        },
      },
    },
  });
  return {
    groups: rows.map((group) => ({
      id: group.id,
      name: group.name,
      description: group.notes,
      loans: group.groupLoans
        .filter(({ loan }) => loan.userId === userId && !loan.deletedAt)
        .map(({ loan }) => ({ id: loan.id, name: loan.loanName })),
    })),
  };
});

export const readLoanRequests = agentRead(
  loanRequestsQuery,
  async ({ userId, query }) => ({
    loanRequests: await listLoanRequestsForUser(userId, {
      role: "approver",
      status: query.status === "all" ? null : undefined,
    }),
  }),
);

export const readPaymentSubmissions = agentRead(
  submissionsQuery,
  async ({ userId, query }) => {
    const ownedIds = db
      .select({ id: loans.id })
      .from(loans)
      .where(and(eq(loans.userId, userId), isNull(loans.deletedAt)));
    const rows = await db.query.loanPaymentSubmissions.findMany({
      where: and(
        inArray(loanPaymentSubmissions.loanId, ownedIds),
        query.status === "pending"
          ? eq(loanPaymentSubmissions.status, "pending")
          : undefined,
        query.loanId
          ? eq(loanPaymentSubmissions.loanId, query.loanId)
          : undefined,
      ),
      orderBy: [desc(loanPaymentSubmissions.createdAt)],
    });
    return { paymentSubmissions: rows.map(serializeSubmission) };
  },
);
