import { and, eq } from "drizzle-orm";
import type { RequestEvent } from "@sveltejs/kit";
import { db } from "$lib/server/db";
import { loanRequests, loanWitnesses } from "$lib/server/db/schema";
import { applyProposedInterestToInvestors } from "$lib/loan-requests/apply-proposed-interest";
import { canTransition } from "$lib/loan-requests/state";
import {
  firstLoanRequestError,
  loanRequestApproveSchema,
  type LoanRequestApprove,
} from "$lib/schemas/loan-request";
import { hasLoanRequestDecideAccess } from "$lib/server/loan-requests/access";
import {
  resolveBorrowerContact,
  resolveWitnessContacts,
  type ContactClash,
} from "$lib/server/loan-requests/contacts";
import {
  insertLoanRows,
  runLoanCreatedSideEffects,
} from "$lib/server/loans/create-loan";
import { validateLoanCrmOwnership } from "$lib/server/loan-crm-ownership";
import { recordMoneyAudit } from "$lib/server/money-audit";
import { invalidateLoanData } from "$lib/server/cache-invalidation";
import { loanWriteSchema } from "$lib/schemas/loan";
import { disbursementReceiptError } from "$lib/payment-receipts";
import { enqueueJob } from "$lib/server/jobs/queue";

class BorrowerClashError extends Error {
  constructor(readonly clash: ContactClash) {
    super("BORROWER_CLASH");
  }
}

function buildApprovalChanges(
  before: typeof loanRequests.$inferSelect,
  edits: LoanRequestApprove["loanEdits"],
): Array<{ field: string; from: unknown; to: unknown }> {
  if (!edits) return [];
  const changes: Array<{ field: string; from: unknown; to: unknown }> = [];
  const check = (field: string, from: unknown, to: unknown) => {
    if (to === undefined) return;
    const fromText = from instanceof Date ? from.toISOString() : from;
    const toText = to instanceof Date ? to.toISOString() : to;
    if (String(fromText) !== String(toText)) {
      changes.push({ field, from, to });
    }
  };
  check("loanName", before.loanName, edits.loanName);
  check("type", before.type, edits.type);
  check("dueDate", before.dueDate, edits.dueDate);
  check("freeLotSqm", before.freeLotSqm, edits.freeLotSqm);
  check("notes", before.notes, edits.notes);
  check("requestedAmount", before.requestedAmount, edits.requestedAmount);
  check(
    "proposedInterestType",
    before.proposedInterestType,
    edits.proposedInterestType,
  );
  check(
    "proposedInterestRate",
    before.proposedInterestRate,
    edits.proposedInterestRate,
  );
  return changes;
}

export async function approveLoanRequest(input: {
  requestId: number;
  actorUserId: string;
  actorEmail?: string | null;
  body: unknown;
  event?: RequestEvent;
}): Promise<
  | { ok: true; loanId: number }
  | { ok: false; status: number; error: string; clash?: unknown }
> {
  if (!(await hasLoanRequestDecideAccess(input.requestId, input.actorUserId))) {
    return { ok: false, status: 404, error: "Not found" };
  }

  const parsed = loanRequestApproveSchema.safeParse(input.body);
  if (!parsed.success) {
    return {
      ok: false,
      status: 400,
      error: firstLoanRequestError(parsed.error),
    };
  }

  const existing = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, input.requestId),
  });
  if (!existing) return { ok: false, status: 404, error: "Not found" };
  if (!canTransition(existing.status, "approve")) {
    return {
      ok: false,
      status: 409,
      error: "This request can no longer be approved.",
    };
  }
  if (existing.version !== parsed.data.version) {
    return {
      ok: false,
      status: 409,
      error: "This request changed, please review again.",
    };
  }

  const receiptError = disbursementReceiptError(parsed.data.investorData);
  if (receiptError) {
    return { ok: false, status: 400, error: receiptError };
  }

  const edits = parsed.data.loanEdits;
  const loanName = edits?.loanName ?? existing.loanName;
  const type = edits?.type ?? existing.type;
  const dueDate = edits?.dueDate ?? existing.dueDate;
  const freeLotSqm =
    edits?.freeLotSqm !== undefined ? edits.freeLotSqm : existing.freeLotSqm;
  const notes = edits?.notes !== undefined ? edits.notes : existing.notes;
  const payload = existing.payload ?? {};
  const rawWitnessIds =
    edits?.witnessIds ??
    (Array.isArray(payload.witnessIds) ? payload.witnessIds : []);
  const witnessIds = await resolveWitnessContacts({
    workspaceOwnerUserId: existing.workspaceOwnerUserId,
    witnessIds: rawWitnessIds.filter(
      (id): id is number => typeof id === "number" && id > 0,
    ),
  });

  const proposedPeriods = Array.isArray(payload.proposedInterestPeriods)
    ? payload.proposedInterestPeriods.map((period) => ({
        dueDate: period.dueDate,
        interestRate: Number(period.interestRate),
        interestType: (period.interestType ?? existing.proposedInterestType) as
          "rate" | "fixed",
      }))
    : [];

  const investorData = applyProposedInterestToInvestors({
    investorData: parsed.data.investorData,
    proposedInterestRate: Number(
      edits?.proposedInterestRate ?? existing.proposedInterestRate,
    ),
    proposedInterestType: (edits?.proposedInterestType ??
      existing.proposedInterestType) as "rate" | "fixed",
    proposedInterestPeriods: proposedPeriods,
  });

  const crmCheck = await validateLoanCrmOwnership(
    existing.workspaceOwnerUserId,
    {
      borrowerId: null,
      investorIds: investorData.map((row) => row.investorId),
    },
  );
  if (!crmCheck.ok) {
    return {
      ok: false,
      status: crmCheck.status,
      error: crmCheck.message,
    };
  }

  const writeBody = {
    loanData: {
      borrowerId: null,
      loanName,
      type,
      dueDate,
      freeLotSqm,
      notes,
    },
    investorData,
    receivedPaymentsByInvestor: [],
    groupIds: existing.groupId != null ? [existing.groupId] : [],
  };

  const writeParsed = loanWriteSchema.safeParse(writeBody);
  if (!writeParsed.success) {
    return {
      ok: false,
      status: 400,
      error: writeParsed.error.issues[0]?.message ?? "Invalid loan data",
    };
  }

  const approvalChanges = buildApprovalChanges(existing, edits);

  let loanId: number;
  try {
    loanId = await db.transaction(async (tx) => {
      const borrower = await resolveBorrowerContact(
        {
          workspaceOwnerUserId: existing.workspaceOwnerUserId,
          requesterUserId: existing.requesterUserId,
        },
        tx,
      );
      if (!borrower.ok) {
        throw new BorrowerClashError(borrower.clash);
      }

      const updated = await tx
        .update(loanRequests)
        .set({
          status: "approved",
          decidedByUserId: input.actorUserId,
          decidedAt: new Date(),
          decisionReason: parsed.data.decisionNote,
          approvalChanges,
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
        throw new Error("CONFLICT");
      }

      const createdLoanId = await insertLoanRows({
        ownerUserId: existing.workspaceOwnerUserId,
        actorUserId: input.actorUserId,
        parsed: {
          ...writeParsed.data,
          loanData: {
            ...writeParsed.data.loanData,
            borrowerId: borrower.borrowerId,
          },
        },
        rawBody: writeBody,
        tx,
      });

      await tx
        .update(loanRequests)
        .set({ approvedLoanId: createdLoanId, updatedAt: new Date() })
        .where(eq(loanRequests.id, existing.id));

      if (witnessIds.length > 0) {
        await tx.insert(loanWitnesses).values(
          witnessIds.slice(0, 2).map((witnessId) => ({
            loanId: createdLoanId,
            witnessId,
            profitType: "rate" as const,
            profitValue: "0",
          })),
        );
      }

      await recordMoneyAudit(tx, {
        actorUserId: input.actorUserId,
        entityType: "loan_request",
        entityId: existing.id,
        loanId: createdLoanId,
        action: "approve",
        after: { loanId: createdLoanId, approvalChanges },
      });

      return createdLoanId;
    });
  } catch (error) {
    if (error instanceof BorrowerClashError) {
      return {
        ok: false,
        status: 409,
        error:
          error.clash.reason === "linked"
            ? "Borrower email already linked to a different account."
            : "Borrower name already used by a different contact.",
        clash: error.clash,
      };
    }
    if (error instanceof Error && error.message === "CONFLICT") {
      return {
        ok: false,
        status: 409,
        error: "This request changed, please review again.",
      };
    }
    throw error;
  }

  await runLoanCreatedSideEffects({
    loanId,
    ownerUserId: existing.workspaceOwnerUserId,
    actorUserId: input.actorUserId,
    actorEmail: input.actorEmail,
    groupIds: existing.groupId != null ? [existing.groupId] : [],
    event: input.event,
  });

  invalidateLoanData();
  await enqueueJob({
    kind: "loan_request.notify",
    payload: {
      requestId: existing.id,
      event: "approved",
      version: existing.version + 1,
      actorUserId: input.actorUserId,
    },
    dedupeKey: `loan_request:${existing.id}:approved:${existing.version + 1}`,
  });

  return { ok: true, loanId };
}

export async function acceptLoanRequest(input: {
  requestId: number;
  actorUserId: string;
  version: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!(await hasLoanRequestDecideAccess(input.requestId, input.actorUserId))) {
    return { ok: false, status: 404, error: "Not found" };
  }
  const existing = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, input.requestId),
  });
  if (!existing) return { ok: false, status: 404, error: "Not found" };
  if (!canTransition(existing.status, "accept")) {
    return {
      ok: false,
      status: 409,
      error: "This request can no longer be accepted.",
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
      status: "accepted",
      acceptedAt: new Date(),
      decidedByUserId: input.actorUserId,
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

  await enqueueJob({
    kind: "loan_request.notify",
    payload: {
      requestId: existing.id,
      event: "accepted",
      version: existing.version + 1,
      actorUserId: input.actorUserId,
    },
    dedupeKey: `loan_request:${existing.id}:accepted:${existing.version + 1}`,
  });
  return { ok: true };
}

export async function rejectLoanRequest(input: {
  requestId: number;
  actorUserId: string;
  reason: string;
  version: number;
}): Promise<{ ok: true } | { ok: false; status: number; error: string }> {
  if (!(await hasLoanRequestDecideAccess(input.requestId, input.actorUserId))) {
    return { ok: false, status: 404, error: "Not found" };
  }
  const existing = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, input.requestId),
  });
  if (!existing) return { ok: false, status: 404, error: "Not found" };
  if (!canTransition(existing.status, "reject")) {
    return {
      ok: false,
      status: 409,
      error: "This request can no longer be rejected.",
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
      status: "rejected",
      decidedByUserId: input.actorUserId,
      decidedAt: new Date(),
      decisionReason: input.reason.trim(),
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

  await enqueueJob({
    kind: "loan_request.notify",
    payload: {
      requestId: existing.id,
      event: "rejected",
      version: existing.version + 1,
      actorUserId: input.actorUserId,
    },
    dedupeKey: `loan_request:${existing.id}:rejected:${existing.version + 1}`,
  });
  return { ok: true };
}
