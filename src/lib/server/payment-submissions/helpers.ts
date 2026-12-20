import { and, eq, gte, ne, sql, sum } from "drizzle-orm";
import {
  loanInvestors,
  loanPaymentSubmissions,
  paymentMethods,
} from "$lib/server/db/schema";
import { db } from "$lib/server/db";
import { centavosToPesos, subC, toCentavos } from "$lib/money/centavos";
import {
  loadLoanLedger,
  periodStatusFromLedger,
} from "$lib/server/loan-ledger";
import {
  normalizePaymentReceipts,
  type PaymentReceipt,
} from "$lib/payment-receipts";
import { parseStorageKey } from "$lib/storage-reference";
import { uploadOwnerUserId } from "$lib/server/storage/access";
import { compareDateKeys, toDateKey, todayKey } from "$lib/dates/business-date";
import type { PaymentSubmissionWrite } from "$lib/schemas/payment-submission";
import type { z } from "zod";
import { paymentSubmissionPurposeSchema } from "$lib/schemas/payment-submission";

export function assertSubmitterReceiptRefs(
  submitterUserId: string,
  receipts: PaymentReceipt[],
): string | null {
  for (const receipt of receipts) {
    const key = parseStorageKey(receipt.imageUrl);
    if (!key) {
      return "Receipts must use stored uploads.";
    }
    if (!key.startsWith(`uploads/${submitterUserId}/`)) {
      return "Receipt must be from your uploads.";
    }
    const owner = uploadOwnerUserId(key);
    if (owner !== submitterUserId) {
      return "Receipt must be from your uploads.";
    }
  }
  return null;
}

export function receiptRowsFromWrite(
  data: Pick<
    PaymentSubmissionWrite,
    "receipts" | "receiptImageUrl" | "receiptExtractedData"
  >,
): PaymentReceipt[] {
  return normalizePaymentReceipts(data);
}

export async function earliestLoanSentDate(
  loanId: number,
): Promise<Date | null> {
  const rows = await db.query.loanInvestors.findMany({
    where: eq(loanInvestors.loanId, loanId),
    columns: { sentDate: true },
  });
  let earliest: Date | null = null;
  for (const row of rows) {
    const sent = new Date(row.sentDate);
    if (Number.isNaN(sent.getTime())) continue;
    if (!earliest || sent < earliest) earliest = sent;
  }
  return earliest;
}

export async function payableBalanceAfterPendingC(
  loanId: number,
  options: {
    paidDateKey?: string;
    excludeSubmissionId?: number;
    client?: Pick<typeof db, "query" | "select">;
  } = {},
): Promise<{ balanceC: number; ledgerBalanceC: number; pendingC: number }> {
  const paidKey = options.paidDateKey ?? todayKey();
  const client = options.client ?? db;
  const ledger = await loadLoanLedger(loanId, { today: paidKey, client });
  const ledgerBalanceC = ledger?.balanceC ?? 0;

  const pendingWhere = and(
    eq(loanPaymentSubmissions.loanId, loanId),
    eq(loanPaymentSubmissions.status, "pending"),
    options.excludeSubmissionId != null
      ? ne(loanPaymentSubmissions.id, options.excludeSubmissionId)
      : sql`true`,
  );
  const pendingRows = await client
    .select({
      total: sum(loanPaymentSubmissions.amount),
    })
    .from(loanPaymentSubmissions)
    .where(pendingWhere);
  const pendingPesos = Number.parseFloat(String(pendingRows[0]?.total ?? "0"));
  const pendingC = Number.isFinite(pendingPesos) ? toCentavos(pendingPesos) : 0;
  const balanceC = Math.max(subC(ledgerBalanceC, pendingC), 0);
  return { balanceC, ledgerBalanceC, pendingC };
}

export async function validateSubmissionAmount(
  loanId: number,
  amountPesos: number,
  options: {
    paidDate: Date;
    excludeSubmissionId?: number;
  },
): Promise<string | null> {
  const paidKey = toDateKey(options.paidDate);
  const today = todayKey();
  if (compareDateKeys(paidKey, today) > 0) {
    return "Paid date cannot be in the future.";
  }
  const earliest = await earliestLoanSentDate(loanId);
  if (earliest) {
    const earliestKey = toDateKey(earliest);
    if (compareDateKeys(paidKey, earliestKey) < 0) {
      return "Paid date cannot be before the loan started.";
    }
  }

  const { balanceC } = await payableBalanceAfterPendingC(loanId, {
    paidDateKey: paidKey,
    excludeSubmissionId: options.excludeSubmissionId,
  });
  if (toCentavos(amountPesos) > balanceC) {
    return `Amount cannot exceed ${centavosToPesos(balanceC).toFixed(2)} remaining.`;
  }
  return null;
}

export async function validateSubmissionPurpose(
  loanId: number,
  purpose: z.infer<typeof paymentSubmissionPurposeSchema>,
  interestPeriodId: number | null,
  paidDate: Date,
): Promise<string | null> {
  if (purpose === "interest_period") {
    if (interestPeriodId == null) {
      return "Select an interest period.";
    }
    const ledger = await loadLoanLedger(loanId, { today: toDateKey(paidDate) });
    if (!ledger) return "Loan not found.";
    const status = periodStatusFromLedger(ledger, interestPeriodId);
    if (status === null) {
      return "Interest period not found on this loan.";
    }
    if (status === "Completed") {
      return "That interest period is already paid.";
    }
  }
  return null;
}

export async function loanBlocksNewSubmissions(
  loanId: number,
): Promise<boolean> {
  const ledger = await loadLoanLedger(loanId);
  if (!ledger) return true;
  return ledger.status === "Completed";
}

export async function resolvePaidToLabel(
  loanOwnerUserId: string,
  paymentMethodId: number | null,
): Promise<{ methodId: number | null; label: string | null }> {
  if (paymentMethodId == null) {
    return { methodId: null, label: null };
  }
  const row = await db.query.paymentMethods.findFirst({
    where: and(
      eq(paymentMethods.id, paymentMethodId),
      eq(paymentMethods.userId, loanOwnerUserId),
    ),
  });
  if (!row) {
    return { methodId: null, label: null };
  }
  const digits = row.accountNumber.replace(/\D/g, "");
  const tail = digits.length >= 4 ? digits.slice(-4) : digits;
  const label = tail ? `${row.bankName} ••••${tail}` : row.bankName;
  return { methodId: row.id, label };
}

export async function countRecentSubmissions(
  loanId: number,
  submitterUserId: string,
): Promise<number> {
  const since = new Date(Date.now() - 60 * 60 * 1000);
  const rows = await db
    .select({ id: loanPaymentSubmissions.id })
    .from(loanPaymentSubmissions)
    .where(
      and(
        eq(loanPaymentSubmissions.loanId, loanId),
        eq(loanPaymentSubmissions.submittedByUserId, submitterUserId),
        gte(loanPaymentSubmissions.createdAt, since),
      ),
    );
  return rows.length;
}

export async function countPendingSubmissions(loanId: number): Promise<number> {
  const rows = await db
    .select({ id: loanPaymentSubmissions.id })
    .from(loanPaymentSubmissions)
    .where(
      and(
        eq(loanPaymentSubmissions.loanId, loanId),
        eq(loanPaymentSubmissions.status, "pending"),
      ),
    );
  return rows.length;
}

export function serializeSubmission(
  row: typeof loanPaymentSubmissions.$inferSelect,
) {
  return {
    id: row.id,
    loanId: row.loanId,
    submittedByUserId: row.submittedByUserId,
    borrowerId: row.borrowerId,
    status: row.status,
    amount: row.amount,
    paidDate: row.paidDate,
    paidToPaymentMethodId: row.paidToPaymentMethodId,
    paidToLabel: row.paidToLabel,
    referenceNumber: row.referenceNumber,
    purpose: row.purpose,
    interestPeriodId: row.interestPeriodId,
    notes: row.notes,
    receipts: row.receipts,
    receiptExtractedData: row.receiptExtractedData,
    outstandingAtSubmit: row.outstandingAtSubmit,
    version: row.version,
    decidedByUserId: row.decidedByUserId,
    decidedAt: row.decidedAt,
    decisionReason: row.decisionReason,
    confirmedAmount: row.confirmedAmount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}
