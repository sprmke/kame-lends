/**
 * Shared loan create path used by POST /api/loans and loan-request approval.
 * Keeps side effects identical so an approved request behaves like "Add loan".
 */
import { eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  interestPeriods,
  loanInvestors,
  loans,
  loanSigningInvitations,
  receivedPayments,
} from "$lib/server/db/schema";
import {
  disbursementReceiptError,
  receiptColumnsFromInput,
  receivedPaymentReceiptError,
} from "$lib/payment-receipts";
import {
  loanPaymentNotesError,
  optionalPaymentNotes,
} from "$lib/payment-notes";
import {
  firstLoanWriteError,
  loanWriteErrorMap,
  loanWriteSchema,
  type LoanWritePayload,
} from "$lib/schemas/loan";
import { validateLoanCrmOwnership } from "$lib/server/loan-crm-ownership";
import { recordMoneyAudit } from "$lib/server/money-audit";
import { syncLoanStatusFromInterestPeriods } from "$lib/server/loan-interest-period-sync";
import { saveLoanContractAndInvitations } from "$lib/server/loan-contract-persistence";
import { toSigningInvitationSummary } from "$lib/loan-signing";
import { resolveAppUrl } from "$lib/server/app-url";
import { invalidateLoanData } from "$lib/server/cache-invalidation";
import type { ContractCustomization } from "$lib/loan-contract-customization";
import type { RequestEvent } from "@sveltejs/kit";

export type CreateLoanInput = {
  ownerUserId: string;
  actorUserId: string;
  actorEmail?: string | null;
  body: unknown;
  /** Optional: skip CRM ownership when contacts were just created for approval. */
  skipCrmCheck?: boolean;
};

export type CreateLoanResult =
  | {
      ok: true;
      loanId: number;
      loan: NonNullable<Awaited<ReturnType<typeof loadCompleteLoan>>>;
      signingInvitations: ReturnType<typeof toSigningInvitationSummary>[];
    }
  | {
      ok: false;
      status: number;
      error: string;
      fieldErrors?: Record<string, string>;
    };

async function loadCompleteLoan(loanId: number) {
  return db.query.loans.findFirst({
    where: eq(loans.id, loanId),
    with: {
      borrower: true,
      loanInvestors: {
        with: {
          investor: true,
          interestPeriods: true,
          receivedPayments: true,
        },
      },
    },
  });
}

export async function insertLoanRows(input: {
  ownerUserId: string;
  actorUserId: string;
  parsed: LoanWritePayload;
  rawBody: Record<string, unknown>;
  tx?: Parameters<Parameters<typeof db.transaction>[0]>[0];
}): Promise<number> {
  const run = async (
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  ) => {
    const { loanData, investorData, receivedPaymentsByInvestor } = input.parsed;
    const body = input.rawBody;

    const newLoan = await tx
      .insert(loans)
      .values({
        userId: input.ownerUserId,
        borrowerId: loanData.borrowerId,
        loanName: loanData.loanName,
        type: loanData.type,
        status: investorData.some((investor) => investor.isPaid === false)
          ? "Partially Funded"
          : "Fully Funded",
        dueDate: loanData.dueDate,
        freeLotSqm: loanData.freeLotSqm,
        notes: loanData.notes,
        profitType: "rate",
        profitValue: "0",
      })
      .returning();
    const createdLoanId = newLoan[0].id;

    const insertedLoanInvestors = await tx
      .insert(loanInvestors)
      .values(
        investorData.map((investor, index) => ({
          loanId: createdLoanId,
          investorId: investor.investorId,
          amount: String(investor.amount),
          interestRate: String(investor.interestRate),
          interestType: investor.interestType,
          sentDate: investor.sentDate,
          isPaid: investor.isPaid,
          hasMultipleInterest: investor.hasMultipleInterest,
          notes: optionalPaymentNotes(
            (body.investorData as Array<{ notes?: unknown }> | undefined)?.[
              index
            ]?.notes,
          ),
          ...receiptColumnsFromInput(
            (body.investorData as Array<Record<string, unknown>> | undefined)?.[
              index
            ] ?? {},
          ),
        })),
      )
      .returning();

    const processedInvestors = new Set<number>();
    for (let index = 0; index < investorData.length; index++) {
      const investor = investorData[index];
      if (
        processedInvestors.has(investor.investorId) ||
        !investor.hasMultipleInterest ||
        investor.interestPeriods.length === 0
      ) {
        continue;
      }
      const firstRow = investorData.findIndex(
        (row) => row.investorId === investor.investorId,
      );
      const loanInvestorId = insertedLoanInvestors[firstRow].id;
      await tx.insert(interestPeriods).values(
        investor.interestPeriods.map((period) => ({
          loanInvestorId,
          dueDate: period.dueDate,
          interestRate: String(period.interestRate),
          interestType: period.interestType,
        })),
      );
      processedInvestors.add(investor.investorId);
    }

    const investorToLoanInvestorId = new Map<number, number>();
    for (let index = 0; index < investorData.length; index++) {
      const investorId = investorData[index].investorId;
      if (!investorToLoanInvestorId.has(investorId)) {
        investorToLoanInvestorId.set(
          investorId,
          insertedLoanInvestors[index].id,
        );
      }
    }

    for (const entry of receivedPaymentsByInvestor) {
      const loanInvestorId = investorToLoanInvestorId.get(entry.investorId);
      if (!loanInvestorId || entry.receivedPayments.length === 0) continue;
      await tx.insert(receivedPayments).values(
        entry.receivedPayments.map((payment) => ({
          loanInvestorId,
          amount: String(payment.amount),
          receivedDate: payment.receivedDate,
          notes: optionalPaymentNotes(payment.notes),
          ...receiptColumnsFromInput(payment),
        })),
      );
    }

    await recordMoneyAudit(tx, {
      actorUserId: input.actorUserId,
      entityType: "loan",
      entityId: createdLoanId,
      loanId: createdLoanId,
      action: "create",
      after: {
        loanName: loanData.loanName,
        dueDate: loanData.dueDate,
        principal: investorData.reduce(
          (sum, investor) => sum + investor.amount,
          0,
        ),
        allocations: investorData.length,
      },
    });

    return createdLoanId;
  };

  if (input.tx) return run(input.tx);
  return db.transaction(run);
}

export async function runLoanCreatedSideEffects(input: {
  loanId: number;
  ownerUserId: string;
  actorUserId: string;
  actorEmail?: string | null;
  contractCustomization?: ContractCustomization | null;
  groupIds?: number[];
  event?: RequestEvent;
}): Promise<ReturnType<typeof toSigningInvitationSummary>[]> {
  const completeLoan = await loadCompleteLoan(input.loanId);
  if (!completeLoan) return [];

  await syncLoanStatusFromInterestPeriods(input.loanId).catch((syncError) => {
    console.error("[loans] status sync failed after create", syncError);
  });

  const { invitations } = await saveLoanContractAndInvitations(
    completeLoan,
    input.contractCustomization ?? null,
  );
  const origin = resolveAppUrl();
  const signingInvitations = invitations.map((invitation) =>
    toSigningInvitationSummary(
      {
        id: invitation.id,
        token: invitation.token,
        partyRole: invitation.partyRole,
        investorId: invitation.investorId,
        partyName: invitation.partyName,
        partyEmail: invitation.partyEmail,
        signatureDataUrl: invitation.signatureDataUrl,
        signedAt: invitation.signedAt,
        consentedAt: invitation.consentedAt,
        expiresAt: invitation.expiresAt,
        loanId: completeLoan.id,
      },
      origin,
      completeLoan.id,
    ),
  );

  invalidateLoanData();

  try {
    const { applyGroupRulesForLoan } = await import("$lib/server/group-access");
    const { attachLoanToGroups } =
      await import("$lib/server/loan-group-attach");
    const { enqueueGroupLoanChanged } = await import("$lib/server/jobs/queue");
    const { scheduleDrain } = await import("$lib/server/jobs/after-response");

    const manualGroupIds = (input.groupIds ?? []).filter(Number.isFinite);
    if (manualGroupIds.length > 0) {
      await attachLoanToGroups({
        loanId: completeLoan.id,
        groupIds: manualGroupIds,
        addedByUserId: input.ownerUserId,
      });
    }
    await applyGroupRulesForLoan(completeLoan.id, input.ownerUserId);
    try {
      const { applyGroupDefaultWitnessesToLoan } =
        await import("$lib/server/groups/apply-default-witnesses");
      await applyGroupDefaultWitnessesToLoan(completeLoan.id);
    } catch (witnessErr) {
      console.error("[groups] default witnesses failed", witnessErr);
    }
    try {
      const { applyAutoAttachSignatureToLoan } =
        await import("$lib/server/signing/auto-attach");
      await applyAutoAttachSignatureToLoan(completeLoan.id);
    } catch (autoSignErr) {
      console.error("[signing] auto attach failed", autoSignErr);
    }
    await enqueueGroupLoanChanged(completeLoan.id, {
      activity: {
        type: "loan_created",
        entityId: completeLoan.id,
        actorUserId: input.actorUserId,
        actorEmail: input.actorEmail ?? undefined,
        summary: `New loan: ${completeLoan.loanName}`,
      },
    });
    if (input.event) scheduleDrain(input.event);
  } catch (groupErr) {
    console.error("[groups] apply rules after loan create failed", groupErr);
  }

  try {
    const { sendLoanCreatedSigningEmails } =
      await import("$lib/server/email/loan-created-email");
    const freshInvitations = await db.query.loanSigningInvitations.findMany({
      where: eq(loanSigningInvitations.loanId, completeLoan.id),
    });
    const emailRecipients = (
      freshInvitations.length > 0 ? freshInvitations : signingInvitations
    ).filter((invitation) => !invitation.signedAt);
    const emailResult = await sendLoanCreatedSigningEmails({
      loanId: completeLoan.id,
      loanName: completeLoan.loanName,
      dueDate: completeLoan.dueDate,
      loanType: completeLoan.type,
      loanStatus: completeLoan.status,
      borrowerName: completeLoan.borrower?.name ?? "",
      principal: completeLoan.loanInvestors.reduce((sum, row) => {
        const amount = Number.parseFloat(row.amount);
        return sum + (Number.isFinite(amount) ? amount : 0);
      }, 0),
      investorNames: completeLoan.loanInvestors
        .map((row) => row.investor?.name?.trim())
        .filter((name): name is string => Boolean(name)),
      recipients: emailRecipients.map((invitation) => ({
        partyRole: invitation.partyRole,
        partyName: invitation.partyName,
        partyEmail: invitation.partyEmail,
        invitationId: invitation.id,
      })),
    });
    if (emailResult.sent > 0 || emailResult.skipped > 0) {
      console.info("[email] loan-created signing emails", {
        loanId: completeLoan.id,
        ...emailResult,
      });
    }
  } catch (emailErr) {
    console.error("[email] loan-created signing emails failed", emailErr);
  }

  return signingInvitations;
}

export async function createLoan(
  input: CreateLoanInput,
): Promise<CreateLoanResult> {
  const parsed = loanWriteSchema.safeParse(input.body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: firstLoanWriteError(parsed.error),
      fieldErrors: loanWriteErrorMap(parsed.error),
    };
  }

  const {
    loanData,
    investorData,
    contractCustomization,
    groupIds: requestedGroupIds,
  } = parsed.data;
  const rawBody =
    input.body && typeof input.body === "object"
      ? (input.body as Record<string, unknown>)
      : {};

  if (!input.skipCrmCheck) {
    const crmCheck = await validateLoanCrmOwnership(input.ownerUserId, {
      borrowerId: loanData.borrowerId,
      investorIds: investorData.map((investor) => investor.investorId),
    });
    if (!crmCheck.ok) {
      return {
        ok: false,
        status: crmCheck.status,
        error: crmCheck.message,
      };
    }
  }

  const disbursementReceiptMessage = disbursementReceiptError(
    rawBody.investorData,
  );
  if (disbursementReceiptMessage) {
    return { ok: false, status: 400, error: disbursementReceiptMessage };
  }
  const receivedReceiptMessage = receivedPaymentReceiptError(
    rawBody.receivedPaymentsByInvestor ?? [],
  );
  if (receivedReceiptMessage) {
    return { ok: false, status: 400, error: receivedReceiptMessage };
  }
  const notesMessage = loanPaymentNotesError({
    investorData: Array.isArray(rawBody.investorData)
      ? (rawBody.investorData as Array<{ notes?: unknown }>)
      : undefined,
    receivedPaymentsByInvestor: Array.isArray(
      rawBody.receivedPaymentsByInvestor,
    )
      ? (rawBody.receivedPaymentsByInvestor as Array<{
          receivedPayments?: Array<{ notes?: unknown }>;
        }>)
      : [],
  });
  if (notesMessage) {
    return { ok: false, status: 400, error: notesMessage };
  }

  const loanId = await insertLoanRows({
    ownerUserId: input.ownerUserId,
    actorUserId: input.actorUserId,
    parsed: parsed.data,
    rawBody,
  });

  const signingInvitations = await runLoanCreatedSideEffects({
    loanId,
    ownerUserId: input.ownerUserId,
    actorUserId: input.actorUserId,
    actorEmail: input.actorEmail,
    contractCustomization: contractCustomization as
      ContractCustomization | null | undefined,
    groupIds: requestedGroupIds,
  });

  const loan = await loadCompleteLoan(loanId);
  if (!loan) {
    return { ok: false, status: 500, error: "Failed to create loan" };
  }

  return { ok: true, loanId, loan, signingInvitations };
}
