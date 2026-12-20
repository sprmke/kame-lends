import { and, eq, isNull } from "drizzle-orm";
import type { RequestEvent } from "@sveltejs/kit";
import { calculateTotalAmount } from "$lib/calculations";
import { toLocalDateString } from "$lib/date-utils";
import { centavosToPesos, toCentavos } from "$lib/money/centavos";
import { parseOptionalPaymentNotes } from "$lib/payment-notes";
import {
  hasPaymentReceipt,
  receiptColumnsFromInput,
  RECEIPT_REQUIRED_ERROR,
  type ReceiptInput,
} from "$lib/payment-receipts";
import {
  receivedPaymentCreateSchema,
  firstSchemaError,
} from "$lib/schemas/payment";
import { invalidateLoanData } from "$lib/server/cache-invalidation";
import { db } from "$lib/server/db";
import {
  investors,
  loanInvestors,
  loans,
  receivedPayments,
} from "$lib/server/db/schema";
import { expectedInterestC, loadLoanLedger } from "$lib/server/loan-ledger";
import {
  recalculateInterestPeriodStatusFromLinkedPayments,
  syncLoanStatusFromInterestPeriods,
} from "$lib/server/loan-interest-period-sync";

const AMOUNT_TOLERANCE_CENTAVOS = 0;

type DbWrite = Pick<typeof db, "insert" | "query" | "select">;

/** Serializes manual payments and payment confirmations on one loan so their balance checks see each other's writes. */
export async function lockLoanForPayment(
  client: DbWrite,
  loanId: number,
): Promise<void> {
  await client
    .select({ id: loans.id })
    .from(loans)
    .where(eq(loans.id, loanId))
    .for("update");
}

export type PaymentCapCheck =
  { ok: true; loanInvestorId: number } | { ok: false; error: string };

/**
 * Checks one payment row against the lender's remaining balance on the loan
 * and, when a period is given, that the period belongs to this lender on this
 * loan and has interest left. Returns the allocation the payment belongs to.
 */
export async function checkReceivedPaymentCaps(
  client: DbWrite,
  input: {
    loanId: number;
    investorId: number;
    interestPeriodId: number | null;
    amount: number;
  },
): Promise<PaymentCapCheck> {
  const lenderPayments = await client.query.loanInvestors.findMany({
    where: and(
      eq(loanInvestors.loanId, input.loanId),
      eq(loanInvestors.investorId, input.investorId),
      isNull(loanInvestors.deletedAt),
    ),
    with: {
      interestPeriods: true,
      receivedPayments: { where: isNull(receivedPayments.deletedAt) },
    },
  });
  if (!lenderPayments.length) {
    return {
      ok: false,
      error: "The selected lender is not assigned to this loan.",
    };
  }

  const totalDue = calculateTotalAmount(lenderPayments);
  const totalReceived = lenderPayments
    .flatMap((payment) => payment.receivedPayments)
    .reduce(
      (sum, payment) => sum + (Number.parseFloat(payment.amount) || 0),
      0,
    );
  if (
    toCentavos(totalReceived) + toCentavos(input.amount) >
    toCentavos(totalDue) + AMOUNT_TOLERANCE_CENTAVOS
  ) {
    return {
      ok: false,
      error: `This exceeds the lender's remaining balance (${Math.max(0, totalDue - totalReceived).toFixed(2)}).`,
    };
  }

  if (input.interestPeriodId === null) {
    return { ok: true, loanInvestorId: lenderPayments[0].id };
  }

  const period = lenderPayments
    .flatMap((payment) => payment.interestPeriods)
    .find((item) => item.id === input.interestPeriodId);
  if (!period) {
    return {
      ok: false,
      error: "The selected interest period does not belong to this loan.",
    };
  }

  const linkedPayments = await client.query.receivedPayments.findMany({
    where: and(
      eq(receivedPayments.interestPeriodId, period.id),
      isNull(receivedPayments.deletedAt),
    ),
  });
  const paidForPeriod = linkedPayments.reduce(
    (sum, payment) => sum + (Number.parseFloat(payment.amount) || 0),
    0,
  );
  const ledger = await loadLoanLedger(input.loanId);
  const periodDue = ledger
    ? centavosToPesos(expectedInterestC(ledger, period.id) ?? 0)
    : 0;

  if (
    toCentavos(paidForPeriod) + toCentavos(input.amount) >
    toCentavos(periodDue) + AMOUNT_TOLERANCE_CENTAVOS
  ) {
    return {
      ok: false,
      error: `This exceeds the remaining interest for that period (${Math.max(0, periodDue - paidForPeriod).toFixed(2)}).`,
    };
  }

  return { ok: true, loanInvestorId: period.loanInvestorId };
}

async function investorName(investorId: number): Promise<string> {
  const row = await db.query.investors.findFirst({
    where: eq(investors.id, investorId),
    columns: { name: true },
  });
  return row?.name?.trim() ?? "";
}

export type RecordReceivedPaymentInput = {
  loanId: number;
  actorUserId: string;
  actorEmail?: string;
  body: unknown;
  sourceSubmissionId?: number;
  event?: RequestEvent;
  /** When set, writes run inside an existing transaction (no cache or jobs). */
  client?: DbWrite;
  skipPostSync?: boolean;
};

export type RecordReceivedPaymentResult =
  | { ok: true; paymentId: number }
  | { ok: false; status: number; error: string };

export async function recordReceivedPayment(
  input: RecordReceivedPaymentInput,
): Promise<RecordReceivedPaymentResult> {
  const parsedBody = receivedPaymentCreateSchema.safeParse(input.body);
  if (!parsedBody.success) {
    return {
      ok: false,
      status: 400,
      error: firstSchemaError(parsedBody.error),
    };
  }

  const body = parsedBody.data as ReceiptInput & {
    investorId: number;
    amount: number;
    receivedDate: Date;
    interestPeriodId: number | null;
    notes?: unknown;
  };

  const investorId = body.investorId;
  const amount = body.amount;
  const receivedDate = body.receivedDate;
  const requestedPeriodId = body.interestPeriodId;

  if (!hasPaymentReceipt(body)) {
    return { ok: false, status: 400, error: RECEIPT_REQUIRED_ERROR };
  }
  const notesParsed = parseOptionalPaymentNotes(body.notes);
  if ("error" in notesParsed) {
    return { ok: false, status: 400, error: notesParsed.error };
  }

  const writePayment = async (
    client: DbWrite,
  ): Promise<RecordReceivedPaymentResult> => {
    await lockLoanForPayment(client, input.loanId);
    const target = await checkReceivedPaymentCaps(client, {
      loanId: input.loanId,
      investorId,
      interestPeriodId: requestedPeriodId,
      amount,
    });
    if (!target.ok) {
      return { ok: false, status: 400, error: target.error };
    }

    const receiptCols = receiptColumnsFromInput(body);
    const [inserted] = await client
      .insert(receivedPayments)
      .values({
        loanInvestorId: target.loanInvestorId,
        interestPeriodId: requestedPeriodId,
        amount: String(amount),
        receivedDate,
        notes: notesParsed.notes,
        sourceSubmissionId: input.sourceSubmissionId ?? null,
        ...receiptCols,
      })
      .returning();
    return { ok: true, paymentId: inserted.id };
  };

  const written = input.client
    ? await writePayment(input.client)
    : await db.transaction(writePayment);
  if (!written.ok) return written;

  if (!input.skipPostSync) {
    if (requestedPeriodId !== null) {
      await recalculateInterestPeriodStatusFromLinkedPayments(
        requestedPeriodId,
      );
    }
    await syncLoanStatusFromInterestPeriods(input.loanId);
  }

  if (!input.client) {
    invalidateLoanData();
    if (input.event) {
      try {
        const { enqueueGroupLoanChanged } =
          await import("$lib/server/jobs/queue");
        const { scheduleDrain } =
          await import("$lib/server/jobs/after-response");
        await enqueueGroupLoanChanged(input.loanId, {
          activity: {
            type: "payment_received",
            entityId: input.loanId,
            actorUserId: input.actorUserId,
            actorEmail: input.actorEmail,
            detail: {
              amount,
              date: toLocalDateString(receivedDate),
              investorName: await investorName(investorId),
            },
          },
        });
        scheduleDrain(input.event);
      } catch (groupErr) {
        console.error("[groups] post-received-payment sync failed", groupErr);
      }
    }
  }

  return written;
}

export type InsertSplitPaymentRow = {
  loanInvestorId: number;
  interestPeriodId: number | null;
  amountPesos: number;
  receivedDate: Date;
  notes: string | null;
  receipts: ReceiptInput;
  sourceSubmissionId?: number;
};

export async function insertReceivedPaymentRow(
  client: DbWrite,
  row: InsertSplitPaymentRow,
): Promise<number> {
  const receiptCols = receiptColumnsFromInput(row.receipts);
  const [inserted] = await client
    .insert(receivedPayments)
    .values({
      loanInvestorId: row.loanInvestorId,
      interestPeriodId: row.interestPeriodId,
      amount: String(row.amountPesos),
      receivedDate: row.receivedDate,
      notes: row.notes,
      sourceSubmissionId: row.sourceSubmissionId ?? null,
      ...receiptCols,
    })
    .returning();
  return inserted.id;
}
