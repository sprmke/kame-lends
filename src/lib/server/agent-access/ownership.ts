/**
 * Checks that run before the route handler when a token makes the request.
 *
 * Several handlers also let a loan's investor or borrower in, or skip a check
 * the screen makes unnecessary. A token only ever works on records its user
 * owns, so each operation names the check it needs. Refusals are 404.
 */
import { json, type RequestEvent } from "@sveltejs/kit";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  debtInterestPeriods,
  debtReceivedPayments,
  debts,
  interestPeriods,
  investors,
  loanInvestors,
  loanPaymentSubmissions,
  loanRequests,
  loans,
  receivedPayments,
} from "$lib/server/db/schema";
import { debtWriteSchema } from "$lib/schemas/debt";
import { notFound } from "$lib/server/route-auth";
import { parseIdParam } from "$lib/server/route-params";

export type AgentGuard = (
  event: RequestEvent,
  userId: string,
) => Promise<Response | null>;

type OwnedLookup = (id: number, userId: string) => Promise<unknown[]>;

function ownedById(lookup: OwnedLookup): AgentGuard {
  return async (event, userId) => {
    const id = parseIdParam(event.params.id);
    if (id === null) return json({ error: "Invalid id" }, { status: 400 });
    return (await lookup(id, userId)).length > 0 ? null : notFound();
  };
}

const liveLoanOf = (userId: string) =>
  and(eq(loans.userId, userId), isNull(loans.deletedAt));

const liveDebtOf = (userId: string) =>
  and(eq(debts.userId, userId), isNull(debts.deletedAt));

export const ownsLoan = ownedById((id, userId) =>
  db
    .select({ id: loans.id })
    .from(loans)
    .where(and(eq(loans.id, id), liveLoanOf(userId))),
);

export const ownsInterestPeriod = ownedById((id, userId) =>
  db
    .select({ id: interestPeriods.id })
    .from(interestPeriods)
    .innerJoin(
      loanInvestors,
      eq(loanInvestors.id, interestPeriods.loanInvestorId),
    )
    .innerJoin(loans, eq(loans.id, loanInvestors.loanId))
    .where(
      and(
        eq(interestPeriods.id, id),
        isNull(loanInvestors.deletedAt),
        liveLoanOf(userId),
      ),
    ),
);

export const ownsReceivedPayment = ownedById((id, userId) =>
  db
    .select({ id: receivedPayments.id })
    .from(receivedPayments)
    .innerJoin(
      loanInvestors,
      eq(loanInvestors.id, receivedPayments.loanInvestorId),
    )
    .innerJoin(loans, eq(loans.id, loanInvestors.loanId))
    .where(
      and(
        eq(receivedPayments.id, id),
        isNull(receivedPayments.deletedAt),
        isNull(loanInvestors.deletedAt),
        liveLoanOf(userId),
      ),
    ),
);

export const ownsPaymentSubmission = ownedById((id, userId) =>
  db
    .select({ id: loanPaymentSubmissions.id })
    .from(loanPaymentSubmissions)
    .innerJoin(loans, eq(loans.id, loanPaymentSubmissions.loanId))
    .where(and(eq(loanPaymentSubmissions.id, id), liveLoanOf(userId))),
);

export const ownsLoanRequest = ownedById((id, userId) =>
  db
    .select({ id: loanRequests.id })
    .from(loanRequests)
    .where(
      and(
        eq(loanRequests.id, id),
        eq(loanRequests.workspaceOwnerUserId, userId),
      ),
    ),
);

export const ownsDebt = ownedById((id, userId) =>
  db
    .select({ id: debts.id })
    .from(debts)
    .where(and(eq(debts.id, id), liveDebtOf(userId))),
);

export const ownsDebtPeriod = ownedById((id, userId) =>
  db
    .select({ id: debtInterestPeriods.id })
    .from(debtInterestPeriods)
    .innerJoin(debts, eq(debts.id, debtInterestPeriods.debtId))
    .where(and(eq(debtInterestPeriods.id, id), liveDebtOf(userId))),
);

export const ownsDebtPayment = ownedById((id, userId) =>
  db
    .select({ id: debtReceivedPayments.id })
    .from(debtReceivedPayments)
    .innerJoin(
      debtInterestPeriods,
      eq(debtInterestPeriods.id, debtReceivedPayments.debtInterestPeriodId),
    )
    .innerJoin(debts, eq(debts.id, debtInterestPeriods.debtId))
    .where(
      and(
        eq(debtReceivedPayments.id, id),
        isNull(debtReceivedPayments.deletedAt),
        liveDebtOf(userId),
      ),
    ),
);

/** The handler reads the body after this, so read a copy. */
async function bodyOf(event: RequestEvent): Promise<unknown> {
  return event.request
    .clone()
    .json()
    .catch(() => null);
}

/** Invalid bodies pass through: the handler answers those with its own 400. */
export const ownsDebtInvestor: AgentGuard = async (event, userId) => {
  const body = debtWriteSchema.safeParse(await bodyOf(event));
  if (!body.success) return null;
  const rows = await db
    .select({ id: investors.id })
    .from(investors)
    .where(
      and(eq(investors.id, body.data.investorId), eq(investors.userId, userId)),
    );
  return rows.length > 0 ? null : notFound("Investor not found");
};

/** Contract details name witnesses by id, and the handler does not check them. */
export const withoutContractDetails: AgentGuard = async (event) => {
  const body = await bodyOf(event);
  if (
    typeof body === "object" &&
    body !== null &&
    "contractCustomization" in body
  ) {
    return json(
      { error: "Contract details can only be edited in the app" },
      { status: 400 },
    );
  }
  return null;
};
