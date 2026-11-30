import { and, eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  borrowers,
  loanPaymentSubmissions,
  loans,
} from "$lib/server/db/schema";
import {
  canTransitionPaymentSubmission,
  MAX_PENDING_SUBMISSIONS_PER_LOAN,
  MAX_SUBMISSIONS_PER_LOAN_PER_HOUR,
} from "$lib/loan-payment-submissions/state";
import {
  firstPaymentSubmissionError,
  paymentSubmissionPatchSchema,
  paymentSubmissionWriteSchema,
} from "$lib/schemas/payment-submission";
import { parseOptionalPaymentNotes } from "$lib/payment-notes";
import { receiptExtractedDataSchema } from "$lib/receipt-extraction-types";
import { centavosToPesos, toCentavos } from "$lib/money/centavos";
import { toDateKey } from "$lib/dates/business-date";
import { enqueueJob } from "$lib/server/jobs/queue";
import { recordMoneyAudit } from "$lib/server/money-audit";
import { canSubmitPaymentOnLoan } from "$lib/server/payment-submissions/access";
import {
  assertSubmitterReceiptRefs,
  countPendingSubmissions,
  countRecentSubmissions,
  loanBlocksNewSubmissions,
  payableBalanceAfterPendingC,
  receiptRowsFromWrite,
  resolvePaidToLabel,
  serializeSubmission,
  validateSubmissionAmount,
  validateSubmissionPurpose,
} from "$lib/server/payment-submissions/helpers";
import { nextPaymentSubmissionStatus } from "$lib/loan-payment-submissions/state";

async function borrowerIdForLoan(loanId: number, userId: string) {
  const row = await db
    .select({ borrowerId: borrowers.id })
    .from(loans)
    .innerJoin(borrowers, eq(borrowers.id, loans.borrowerId))
    .where(and(eq(loans.id, loanId), eq(borrowers.borrowerUserId, userId)))
    .limit(1);
  return row[0]?.borrowerId ?? null;
}

export async function listPaymentSubmissionsForLoan(
  loanId: number,
  viewerUserId: string,
  viewerIsBorrowerOnly: boolean,
) {
  const rows = await db.query.loanPaymentSubmissions.findMany({
    where: eq(loanPaymentSubmissions.loanId, loanId),
    orderBy: (table, { desc }) => [desc(table.createdAt)],
  });
  const filtered = viewerIsBorrowerOnly
    ? rows.filter((row) => row.submittedByUserId === viewerUserId)
    : rows;
  return filtered.map(serializeSubmission);
}

export async function createPaymentSubmission(input: {
  loanId: number;
  submitterUserId: string;
  body: unknown;
}): Promise<
  | { ok: true; submission: ReturnType<typeof serializeSubmission> }
  | { ok: false; status: number; error: string }
> {
  if (!(await canSubmitPaymentOnLoan(input.loanId, input.submitterUserId))) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (await loanBlocksNewSubmissions(input.loanId)) {
    return {
      ok: false,
      status: 409,
      error: "This loan is already paid.",
    };
  }

  const parsed = paymentSubmissionWriteSchema.safeParse(input.body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: firstPaymentSubmissionError(parsed.error),
    };
  }
  const data = parsed.data;

  const notesParsed = parseOptionalPaymentNotes(data.notes);
  if ("error" in notesParsed) {
    return { ok: false, status: 400, error: notesParsed.error };
  }

  const receipts = receiptRowsFromWrite(data);
  const receiptError = assertSubmitterReceiptRefs(
    input.submitterUserId,
    receipts,
  );
  if (receiptError) {
    return { ok: false, status: 400, error: receiptError };
  }

  const amountError = await validateSubmissionAmount(
    input.loanId,
    data.amount,
    {
      paidDate: data.paidDate,
    },
  );
  if (amountError) {
    return { ok: false, status: 400, error: amountError };
  }

  const purposeError = await validateSubmissionPurpose(
    input.loanId,
    data.purpose,
    data.interestPeriodId,
    data.paidDate,
  );
  if (purposeError) {
    return { ok: false, status: 400, error: purposeError };
  }

  const pendingCount = await countPendingSubmissions(input.loanId);
  if (pendingCount >= MAX_PENDING_SUBMISSIONS_PER_LOAN) {
    return {
      ok: false,
      status: 429,
      error: `This loan already has ${MAX_PENDING_SUBMISSIONS_PER_LOAN} payments waiting for review.`,
    };
  }

  const recentCount = await countRecentSubmissions(
    input.loanId,
    input.submitterUserId,
  );
  if (recentCount >= MAX_SUBMISSIONS_PER_LOAN_PER_HOUR) {
    return {
      ok: false,
      status: 429,
      error: "Too many submissions. Try again later.",
    };
  }

  const loan = await db.query.loans.findFirst({
    where: eq(loans.id, input.loanId),
    columns: { userId: true },
  });
  if (!loan) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const paidTo = await resolvePaidToLabel(
    loan.userId,
    data.paidToPaymentMethodId,
  );

  const { ledgerBalanceC } = await payableBalanceAfterPendingC(input.loanId, {
    paidDateKey: undefined,
  });
  const outstandingAtSubmit = centavosToPesos(ledgerBalanceC);

  const borrowerId = await borrowerIdForLoan(
    input.loanId,
    input.submitterUserId,
  );

  const extracted = data.receiptExtractedData
    ? receiptExtractedDataSchema.safeParse(data.receiptExtractedData)
    : null;

  const [created] = await db
    .insert(loanPaymentSubmissions)
    .values({
      loanId: input.loanId,
      submittedByUserId: input.submitterUserId,
      borrowerId,
      amount: String(data.amount),
      paidDate: data.paidDate,
      paidToPaymentMethodId: paidTo.methodId,
      paidToLabel: paidTo.label,
      referenceNumber: data.referenceNumber,
      purpose: data.purpose,
      interestPeriodId: data.interestPeriodId,
      notes: notesParsed.notes,
      receipts,
      receiptExtractedData: extracted?.success ? extracted.data : null,
      outstandingAtSubmit: String(outstandingAtSubmit),
      status: "pending",
      version: 1,
    })
    .returning();

  await recordMoneyAudit(db, {
    actorUserId: input.submitterUserId,
    entityType: "loan",
    entityId: input.loanId,
    loanId: input.loanId,
    action: "payment",
    after: {
      submissionId: created.id,
      amount: created.amount,
      status: created.status,
    },
  });

  await enqueueJob({
    kind: "payment_submission.notify",
    payload: {
      submissionId: created.id,
      event: "submitted",
      version: created.version,
      actorUserId: input.submitterUserId,
    },
    dedupeKey: `payment_submission:${created.id}:submitted:${created.version}`,
  });

  return { ok: true, submission: serializeSubmission(created) };
}

export async function updatePaymentSubmission(input: {
  submissionId: number;
  submitterUserId: string;
  body: unknown;
}): Promise<
  | { ok: true; submission: ReturnType<typeof serializeSubmission> }
  | { ok: false; status: number; error: string }
> {
  const existing = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, input.submissionId),
  });
  if (!existing || existing.submittedByUserId !== input.submitterUserId) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (!canTransitionPaymentSubmission(existing.status, "edit")) {
    return {
      ok: false,
      status: 409,
      error: "Only pending submissions can be edited.",
    };
  }

  const parsed = paymentSubmissionPatchSchema.safeParse(input.body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: firstPaymentSubmissionError(parsed.error),
    };
  }
  const data = parsed.data;
  if (data.version !== existing.version) {
    return {
      ok: false,
      status: 409,
      error: "This submission changed, please review again.",
    };
  }

  const notesParsed = parseOptionalPaymentNotes(data.notes);
  if ("error" in notesParsed) {
    return { ok: false, status: 400, error: notesParsed.error };
  }

  const receipts = receiptRowsFromWrite(data);
  const receiptError = assertSubmitterReceiptRefs(
    input.submitterUserId,
    receipts,
  );
  if (receiptError) {
    return { ok: false, status: 400, error: receiptError };
  }

  const amountError = await validateSubmissionAmount(
    existing.loanId,
    data.amount,
    {
      paidDate: data.paidDate,
      excludeSubmissionId: existing.id,
    },
  );
  if (amountError) {
    return { ok: false, status: 400, error: amountError };
  }

  const purposeError = await validateSubmissionPurpose(
    existing.loanId,
    data.purpose,
    data.interestPeriodId,
    data.paidDate,
  );
  if (purposeError) {
    return { ok: false, status: 400, error: purposeError };
  }

  const loan = await db.query.loans.findFirst({
    where: eq(loans.id, existing.loanId),
    columns: { userId: true },
  });
  if (!loan) {
    return { ok: false, status: 404, error: "Not found" };
  }
  const paidTo = await resolvePaidToLabel(
    loan.userId,
    data.paidToPaymentMethodId,
  );

  const extracted = data.receiptExtractedData
    ? receiptExtractedDataSchema.safeParse(data.receiptExtractedData)
    : null;

  const updated = await db
    .update(loanPaymentSubmissions)
    .set({
      amount: String(data.amount),
      paidDate: data.paidDate,
      paidToPaymentMethodId: paidTo.methodId,
      paidToLabel: paidTo.label,
      referenceNumber: data.referenceNumber,
      purpose: data.purpose,
      interestPeriodId: data.interestPeriodId,
      notes: notesParsed.notes,
      receipts,
      receiptExtractedData: extracted?.success ? extracted.data : null,
      version: existing.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(loanPaymentSubmissions.id, existing.id),
        eq(loanPaymentSubmissions.version, existing.version),
        eq(loanPaymentSubmissions.status, "pending"),
      ),
    )
    .returning();
  if (updated.length === 0) {
    return {
      ok: false,
      status: 409,
      error: "This submission changed, please review again.",
    };
  }

  await recordMoneyAudit(db, {
    actorUserId: input.submitterUserId,
    entityType: "loan",
    entityId: existing.loanId,
    loanId: existing.loanId,
    action: "update",
    before: { submissionId: existing.id, version: existing.version },
    after: { submissionId: existing.id, version: updated[0].version },
  });

  return { ok: true, submission: serializeSubmission(updated[0]) };
}

export async function withdrawPaymentSubmission(input: {
  submissionId: number;
  submitterUserId: string;
  version: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  const existing = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, input.submissionId),
  });
  if (!existing || existing.submittedByUserId !== input.submitterUserId) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (!canTransitionPaymentSubmission(existing.status, "withdraw")) {
    return {
      ok: false,
      status: 409,
      error: "This submission can no longer be withdrawn.",
    };
  }
  if (existing.version !== input.version) {
    return {
      ok: false,
      status: 409,
      error: "This submission changed, please review again.",
    };
  }

  const nextStatus = nextPaymentSubmissionStatus(existing.status, "withdraw");
  if (!nextStatus) {
    return {
      ok: false,
      status: 409,
      error: "This submission cannot be withdrawn.",
    };
  }

  const updated = await db
    .update(loanPaymentSubmissions)
    .set({
      status: nextStatus,
      decidedAt: new Date(),
      decisionReason: "Withdrawn by borrower",
      version: existing.version + 1,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(loanPaymentSubmissions.id, existing.id),
        eq(loanPaymentSubmissions.version, existing.version),
        eq(loanPaymentSubmissions.status, existing.status),
      ),
    )
    .returning();
  if (updated.length === 0) {
    return {
      ok: false,
      status: 409,
      error: "This submission changed, please review again.",
    };
  }

  await enqueueJob({
    kind: "payment_submission.notify",
    payload: {
      submissionId: existing.id,
      event: "withdrawn",
      version: updated[0].version,
      actorUserId: input.submitterUserId,
    },
    dedupeKey: `payment_submission:${existing.id}:withdrawn:${updated[0].version}`,
  });

  return { ok: true };
}

export async function previewPaymentSubmission(input: {
  loanId: number;
  userId: string;
  amount?: number;
  paidDate?: Date;
  purpose?: string;
}): Promise<
  | {
      ok: true;
      outstanding: number;
      remainingAfter: number;
      pendingHeld: number;
    }
  | { ok: false; status: number; error: string }
> {
  if (!(await canSubmitPaymentOnLoan(input.loanId, input.userId))) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const paidDate = input.paidDate ?? new Date();
  const { balanceC, pendingC } = await payableBalanceAfterPendingC(
    input.loanId,
    { paidDateKey: toDateKey(paidDate) },
  );

  const amountC =
    input.amount != null && Number.isFinite(input.amount)
      ? Math.max(0, toCentavos(input.amount))
      : 0;
  const remainingC = Math.max(balanceC - amountC, 0);

  return {
    ok: true,
    outstanding: centavosToPesos(balanceC),
    remainingAfter: centavosToPesos(remainingC),
    pendingHeld: centavosToPesos(pendingC),
  };
}
