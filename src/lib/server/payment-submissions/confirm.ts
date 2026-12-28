import { and, eq, isNull } from "drizzle-orm";
import type { RequestEvent } from "@sveltejs/kit";
import { db } from "$lib/server/db";
import {
  interestPeriods,
  loanInvestors,
  loanPaymentSubmissions,
} from "$lib/server/db/schema";
import {
  canTransitionPaymentSubmission,
  nextPaymentSubmissionStatus,
} from "$lib/loan-payment-submissions/state";
import {
  firstPaymentSubmissionError,
  paymentSubmissionConfirmSchema,
  paymentSubmissionRejectSchema,
} from "$lib/schemas/payment-submission";
import { centavosToPesos, toCentavos } from "$lib/money/centavos";
import {
  proposePaymentSplit,
  paymentSplitSumsTo,
  type ProposedPaymentSplitRow,
} from "$lib/money/propose-payment-split";
import type { PaymentSplitPurpose } from "$lib/money/propose-payment-split";
import { resolveConfirmSplit } from "$lib/money/resolve-confirm-split";
import { toDateKey } from "$lib/dates/business-date";
import { toLocalDateString } from "$lib/date-utils";
import { invalidateLoanData } from "$lib/server/cache-invalidation";
import { enqueueGroupLoanChanged, enqueueJob } from "$lib/server/jobs/queue";
import { loadLoanLedger } from "$lib/server/loan-ledger";
import {
  recalculateInterestPeriodStatusFromLinkedPayments,
  syncLoanStatusFromInterestPeriods,
} from "$lib/server/loan-interest-period-sync";
import {
  checkReceivedPaymentCaps,
  insertReceivedPaymentRow,
  lockLoanForPayment,
} from "$lib/server/payments/record-received-payments";
import { recordMoneyAudit } from "$lib/server/money-audit";
import {
  canConfirmPaymentSubmission,
  canViewPaymentSubmission,
} from "$lib/server/payment-submissions/access";
import {
  payableBalanceAfterPendingC,
  serializeSubmission,
} from "$lib/server/payment-submissions/helpers";

class ConfirmRefusedError extends Error {}

function splitFromInput(
  rows: Array<{
    loanInvestorId: number;
    interestPeriodId: number | null;
    amount: number;
  }>,
): ProposedPaymentSplitRow[] {
  return rows.map((row) => ({
    loanInvestorId: row.loanInvestorId,
    investorId: 0,
    investorName: "",
    interestPeriodId: row.interestPeriodId,
    amountC: toCentavos(row.amount),
  }));
}

async function enrichSplitNames(
  loanId: number,
  rows: ProposedPaymentSplitRow[],
): Promise<ProposedPaymentSplitRow[]> {
  const allocations = await db.query.loanInvestors.findMany({
    where: eq(loanInvestors.loanId, loanId),
    with: { investor: true },
  });
  const byId = new Map(allocations.map((row) => [row.id, row]));
  return rows.map((row) => {
    const allocation = byId.get(row.loanInvestorId);
    return {
      ...row,
      investorId: allocation?.investorId ?? row.investorId,
      investorName: allocation?.investor?.name?.trim() ?? row.investorName,
    };
  });
}

export async function proposeSplitForSubmission(
  submissionId: number,
  ownerUserId: string,
  amountOverride?: number,
): Promise<
  | { ok: true; rows: ProposedPaymentSplitRow[]; amountC: number }
  | { ok: false; status: number; error: string }
> {
  if (!(await canConfirmPaymentSubmission(submissionId, ownerUserId))) {
    return { ok: false, status: 404, error: "Not found" };
  }
  const submission = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, submissionId),
  });
  if (!submission || submission.status !== "pending") {
    return { ok: false, status: 404, error: "Not found" };
  }

  const amountPesos =
    amountOverride ?? Number.parseFloat(String(submission.amount));
  if (!Number.isFinite(amountPesos) || amountPesos <= 0) {
    return { ok: false, status: 400, error: "Invalid amount." };
  }
  const amountC = toCentavos(amountPesos);
  const paidKey = toDateKey(submission.paidDate);
  const ledger = await loadLoanLedger(submission.loanId, { today: paidKey });
  if (!ledger) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const purpose = submission.purpose as PaymentSplitPurpose;
  const rows = proposePaymentSplit(ledger, amountC, {
    purpose,
    interestPeriodId: submission.interestPeriodId,
  });
  const enriched = await enrichSplitNames(submission.loanId, rows);
  return { ok: true, rows: enriched, amountC };
}

export async function confirmPaymentSubmission(input: {
  submissionId: number;
  ownerUserId: string;
  actorEmail?: string | null;
  body: unknown;
  event?: RequestEvent;
}): Promise<
  | { ok: true; submission: ReturnType<typeof serializeSubmission> }
  | { ok: false; status: number; error: string }
> {
  if (
    !(await canConfirmPaymentSubmission(input.submissionId, input.ownerUserId))
  ) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const existing = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, input.submissionId),
  });
  if (!existing) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (!canTransitionPaymentSubmission(existing.status, "confirm")) {
    return {
      ok: false,
      status: 409,
      error: "This submission is no longer pending.",
    };
  }

  const parsed = paymentSubmissionConfirmSchema.safeParse(input.body);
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

  const confirmedPesos =
    data.confirmedAmount ?? Number.parseFloat(String(existing.amount));
  if (!Number.isFinite(confirmedPesos) || confirmedPesos <= 0) {
    return { ok: false, status: 400, error: "Invalid amount." };
  }
  const confirmedC = toCentavos(confirmedPesos);

  const paidKey = toDateKey(existing.paidDate);
  const ledger = await loadLoanLedger(existing.loanId, { today: paidKey });
  if (!ledger) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const proposedRows = await enrichSplitNames(
    existing.loanId,
    proposePaymentSplit(ledger, confirmedC, {
      purpose: existing.purpose as PaymentSplitPurpose,
      interestPeriodId: existing.interestPeriodId,
    }),
  );
  const clientSplit = data.split?.length
    ? await enrichSplitNames(existing.loanId, splitFromInput(data.split))
    : null;
  const splitRows = resolveConfirmSplit({
    clientSplit,
    proposed: proposedRows,
    confirmedC,
  });

  if (!paymentSplitSumsTo(splitRows, confirmedC)) {
    return {
      ok: false,
      status: 400,
      error: "Split amounts must equal the confirmed amount.",
    };
  }

  const receiptPayload = {
    receipts: existing.receipts,
    receiptImageUrl: existing.receipts[0]?.imageUrl ?? null,
    receiptExtractedData: existing.receiptExtractedData,
  };

  const periodIds = new Set<number>();

  try {
    await db.transaction(async (tx) => {
      await lockLoanForPayment(tx, existing.loanId);
      const current = await tx.query.loanPaymentSubmissions.findFirst({
        where: eq(loanPaymentSubmissions.id, existing.id),
        columns: { status: true, version: true },
      });
      if (
        current?.status !== "pending" ||
        current.version !== existing.version
      ) {
        throw new Error("CONFLICT");
      }
      const { balanceC } = await payableBalanceAfterPendingC(existing.loanId, {
        paidDateKey: paidKey,
        excludeSubmissionId: existing.id,
        client: tx,
      });
      if (confirmedC > balanceC) {
        throw new ConfirmRefusedError(
          `Amount exceeds ${centavosToPesos(balanceC).toFixed(2)} remaining.`,
        );
      }

      for (const row of splitRows) {
        if (row.amountC <= 0) continue;
        const allocation = await tx.query.loanInvestors.findFirst({
          where: and(
            eq(loanInvestors.id, row.loanInvestorId),
            eq(loanInvestors.loanId, existing.loanId),
            isNull(loanInvestors.deletedAt),
          ),
        });
        if (!allocation) {
          throw new ConfirmRefusedError("Invalid split row for this loan.");
        }
        const target = await checkReceivedPaymentCaps(tx, {
          loanId: existing.loanId,
          investorId: allocation.investorId,
          interestPeriodId: row.interestPeriodId,
          amount: centavosToPesos(row.amountC),
        });
        if (!target.ok) {
          throw new ConfirmRefusedError(target.error);
        }
        if (row.interestPeriodId != null) {
          // An investor can have several shares, and the periods sit on one of them.
          const [period] = await tx
            .select({ id: interestPeriods.id })
            .from(interestPeriods)
            .innerJoin(
              loanInvestors,
              eq(loanInvestors.id, interestPeriods.loanInvestorId),
            )
            .where(
              and(
                eq(interestPeriods.id, row.interestPeriodId),
                eq(loanInvestors.loanId, existing.loanId),
                eq(loanInvestors.investorId, allocation.investorId),
                isNull(loanInvestors.deletedAt),
              ),
            )
            .limit(1);
          if (!period) throw new Error("Invalid split row for this loan.");
        }
        await insertReceivedPaymentRow(tx, {
          loanInvestorId:
            row.interestPeriodId == null
              ? row.loanInvestorId
              : target.loanInvestorId,
          interestPeriodId: row.interestPeriodId,
          amountPesos: centavosToPesos(row.amountC),
          receivedDate: existing.paidDate,
          notes: existing.notes,
          receipts: receiptPayload,
          sourceSubmissionId: existing.id,
        });
        if (row.interestPeriodId != null) {
          periodIds.add(row.interestPeriodId);
        }
      }

      const nextStatus = nextPaymentSubmissionStatus(
        existing.status,
        "confirm",
      );
      if (!nextStatus) {
        throw new Error("Cannot confirm.");
      }

      const updated = await tx
        .update(loanPaymentSubmissions)
        .set({
          status: nextStatus,
          decidedByUserId: input.ownerUserId,
          decidedAt: new Date(),
          confirmedAmount: String(confirmedPesos),
          decisionReason: data.decisionNote,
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
        throw new Error("CONFLICT");
      }

      await recordMoneyAudit(tx, {
        actorUserId: input.ownerUserId,
        entityType: "loan",
        entityId: existing.loanId,
        loanId: existing.loanId,
        action: "payment",
        after: {
          submissionId: existing.id,
          confirmedAmount: confirmedPesos,
          paymentRows: splitRows.length,
        },
      });
    });
  } catch (error) {
    if (error instanceof ConfirmRefusedError) {
      return { ok: false, status: 400, error: error.message };
    }
    if (error instanceof Error && error.message === "CONFLICT") {
      return {
        ok: false,
        status: 409,
        error: "This submission changed, please review again.",
      };
    }
    console.error("Confirm payment submission failed:", error);
    return {
      ok: false,
      status: 500,
      error: "Could not confirm this payment.",
    };
  }

  for (const periodId of periodIds) {
    await recalculateInterestPeriodStatusFromLinkedPayments(periodId);
  }
  await syncLoanStatusFromInterestPeriods(existing.loanId);
  invalidateLoanData();

  const refreshed = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, existing.id),
  });
  if (!refreshed) {
    return { ok: false, status: 500, error: "Confirm failed." };
  }

  await enqueueJob({
    kind: "payment_submission.notify",
    payload: {
      submissionId: existing.id,
      event: "confirmed",
      version: refreshed.version,
      actorUserId: input.ownerUserId,
      confirmedAmount: confirmedPesos,
    },
    dedupeKey: `payment_submission:${existing.id}:confirmed:${refreshed.version}`,
  });

  try {
    const investorNames = [
      ...new Set(
        splitRows
          .map((row) => row.investorName?.trim())
          .filter((name): name is string => Boolean(name)),
      ),
    ];
    await enqueueGroupLoanChanged(existing.loanId, {
      activity: {
        type: "payment_received",
        entityId: existing.loanId,
        actorUserId: input.ownerUserId,
        actorEmail: input.actorEmail ?? undefined,
        detail: {
          amount: confirmedPesos,
          date: toLocalDateString(existing.paidDate),
          investorName: investorNames.join(", "),
        },
      },
    });
    if (input.event) {
      const { scheduleDrain } = await import("$lib/server/jobs/after-response");
      scheduleDrain(input.event);
    }
  } catch (groupErr) {
    console.error("[groups] post-confirm-payment sync failed", groupErr);
  }

  return { ok: true, submission: serializeSubmission(refreshed) };
}

export async function rejectPaymentSubmission(input: {
  submissionId: number;
  ownerUserId: string;
  body: unknown;
}): Promise<
  | { ok: true; submission: ReturnType<typeof serializeSubmission> }
  | { ok: false; status: number; error: string }
> {
  if (
    !(await canConfirmPaymentSubmission(input.submissionId, input.ownerUserId))
  ) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const existing = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, input.submissionId),
  });
  if (!existing) {
    return { ok: false, status: 404, error: "Not found" };
  }
  if (!canTransitionPaymentSubmission(existing.status, "reject")) {
    return {
      ok: false,
      status: 409,
      error: "This submission is no longer pending.",
    };
  }

  const parsed = paymentSubmissionRejectSchema.safeParse(input.body);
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

  const nextStatus = nextPaymentSubmissionStatus(existing.status, "reject");
  if (!nextStatus) {
    return { ok: false, status: 409, error: "Cannot reject." };
  }

  const updated = await db
    .update(loanPaymentSubmissions)
    .set({
      status: nextStatus,
      decidedByUserId: input.ownerUserId,
      decidedAt: new Date(),
      decisionReason: data.reason,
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

  await enqueueJob({
    kind: "payment_submission.notify",
    payload: {
      submissionId: existing.id,
      event: "rejected",
      version: updated[0].version,
      actorUserId: input.ownerUserId,
      reason: data.reason,
    },
    dedupeKey: `payment_submission:${existing.id}:rejected:${updated[0].version}`,
  });

  return { ok: true, submission: serializeSubmission(updated[0]) };
}

export async function getPaymentSubmissionForViewer(
  submissionId: number,
  userId: string,
): Promise<
  | { ok: true; submission: ReturnType<typeof serializeSubmission> }
  | { ok: false; status: number; error: string }
> {
  if (!(await canViewPaymentSubmission(submissionId, userId))) {
    return { ok: false, status: 404, error: "Not found" };
  }
  const row = await db.query.loanPaymentSubmissions.findFirst({
    where: eq(loanPaymentSubmissions.id, submissionId),
  });
  if (!row) {
    return { ok: false, status: 404, error: "Not found" };
  }
  return { ok: true, submission: serializeSubmission(row) };
}
