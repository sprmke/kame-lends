import { and, eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  borrowers,
  investors,
  loanInvestors,
  loanPaymentSubmissions,
  loans,
} from "$lib/server/db/schema";
import { hasLoanAdminAccess } from "$lib/server/access-control";

export async function canSubmitPaymentOnLoan(
  loanId: number,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: loans.id })
    .from(loans)
    .innerJoin(borrowers, eq(borrowers.id, loans.borrowerId))
    .where(and(eq(loans.id, loanId), eq(borrowers.borrowerUserId, userId)))
    .limit(1);
  return rows.length > 0;
}

export async function canConfirmPaymentSubmission(
  submissionId: number,
  userId: string,
): Promise<boolean> {
  const row = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, submissionId),
    columns: { loanId: true },
  });
  if (!row) return false;
  return hasLoanAdminAccess(row.loanId, userId);
}

export async function canViewPaymentSubmissionsOnLoan(
  loanId: number,
  userId: string,
): Promise<boolean> {
  if (await hasLoanAdminAccess(loanId, userId)) return true;

  const asBorrower = await db
    .select({ id: loans.id })
    .from(loans)
    .innerJoin(borrowers, eq(borrowers.id, loans.borrowerId))
    .where(and(eq(loans.id, loanId), eq(borrowers.borrowerUserId, userId)))
    .limit(1);
  if (asBorrower.length > 0) return true;

  const asInvestor = await db
    .select({ id: loanInvestors.id })
    .from(loanInvestors)
    .innerJoin(investors, eq(investors.id, loanInvestors.investorId))
    .where(
      and(
        eq(loanInvestors.loanId, loanId),
        eq(investors.investorUserId, userId),
      ),
    )
    .limit(1);
  return asInvestor.length > 0;
}

export async function canViewPaymentSubmission(
  submissionId: number,
  userId: string,
): Promise<boolean> {
  const row = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, submissionId),
    columns: { loanId: true, submittedByUserId: true },
  });
  if (!row) return false;
  if (row.submittedByUserId === userId) return true;
  return canViewPaymentSubmissionsOnLoan(row.loanId, userId);
}

export async function canEditPaymentSubmission(
  submissionId: number,
  userId: string,
): Promise<boolean> {
  const row = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, submissionId),
    columns: { submittedByUserId: true, status: true },
  });
  if (!row || row.submittedByUserId !== userId) return false;
  return row.status === "pending";
}
