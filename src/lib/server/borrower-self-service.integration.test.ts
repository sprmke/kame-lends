import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  borrowers,
  interestPeriods,
  investors,
  loanInvestors,
  loanPaymentSubmissions,
  loanRequests,
  loans,
  moneyAuditEvents,
  receivedPayments,
  users,
} from "$lib/server/db/schema";
import { approveLoanRequest } from "$lib/server/loan-requests/approve";
import { confirmPaymentSubmission } from "$lib/server/payment-submissions/confirm";

/**
 * Money-path coverage for borrower self-service: approve applies proposed
 * interest and CRM checks; confirm links periods and rejects stale versions.
 */
describe("borrower self-service money paths", () => {
  const tag = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let ownerId = "";
  let requesterId = "";
  let outsiderId = "";
  let investorId = 0;
  let outsiderInvestorId = 0;
  let borrowerId = 0;
  let requestId = 0;
  let approvedLoanId: number | null = null;
  let paymentLoanId = 0;
  let paymentAllocationId = 0;
  let paymentPeriodId = 0;
  let submissionId = 0;

  beforeAll(async () => {
    ownerId = `bss-owner-${tag}`;
    requesterId = `bss-requester-${tag}`;
    outsiderId = `bss-outsider-${tag}`;

    await db.insert(users).values([
      {
        id: ownerId,
        name: "BSS Owner",
        email: `bss-owner-${tag}@example.test`,
        role: "admin",
      },
      {
        id: requesterId,
        name: "BSS Requester",
        email: `bss-requester-${tag}@example.test`,
        role: "investor",
      },
      {
        id: outsiderId,
        name: "BSS Outsider",
        email: `bss-outsider-${tag}@example.test`,
        role: "admin",
      },
    ]);

    const [borrower] = await db
      .insert(borrowers)
      .values({
        userId: ownerId,
        borrowerUserId: requesterId,
        name: "BSS Borrower",
        email: `bss-requester-${tag}@example.test`,
      })
      .returning();
    borrowerId = borrower.id;

    const [investor] = await db
      .insert(investors)
      .values({
        userId: ownerId,
        name: "BSS Investor",
        email: `bss-investor-${tag}@example.test`,
      })
      .returning();
    investorId = investor.id;

    const [outsiderInvestor] = await db
      .insert(investors)
      .values({
        userId: outsiderId,
        name: "Outsider Investor",
        email: `bss-out-inv-${tag}@example.test`,
      })
      .returning();
    outsiderInvestorId = outsiderInvestor.id;

    const [request] = await db
      .insert(loanRequests)
      .values({
        workspaceOwnerUserId: ownerId,
        requesterUserId: requesterId,
        borrowerId,
        status: "pending",
        loanName: `BSS Request ${tag}`,
        type: "Lot Title",
        dueDate: new Date("2027-12-31T00:00:00.000Z"),
        requestedAmount: "50000",
        proposedInterestType: "rate",
        proposedInterestRate: "3",
        payload: {
          proposedInterestPeriods: [
            {
              dueDate: "2027-06-30",
              interestRate: 3,
              interestType: "rate",
            },
          ],
        },
        version: 1,
      })
      .returning();
    requestId = request.id;

    const [paymentLoan] = await db
      .insert(loans)
      .values({
        userId: ownerId,
        borrowerId,
        loanName: `BSS Payment Loan ${tag}`,
        type: "Lot Title",
        dueDate: new Date("2027-12-31T00:00:00.000Z"),
        status: "Fully Funded",
      })
      .returning();
    paymentLoanId = paymentLoan.id;

    const [allocation] = await db
      .insert(loanInvestors)
      .values({
        loanId: paymentLoanId,
        investorId,
        amount: "100000",
        interestRate: "5",
        interestType: "rate",
        sentDate: new Date("2026-01-15T00:00:00.000Z"),
        isPaid: true,
        hasMultipleInterest: true,
      })
      .returning();
    paymentAllocationId = allocation.id;

    const [period] = await db
      .insert(interestPeriods)
      .values({
        loanInvestorId: paymentAllocationId,
        dueDate: new Date("2026-06-30T00:00:00.000Z"),
        interestRate: "5",
        interestType: "rate",
        status: "Pending",
      })
      .returning();
    paymentPeriodId = period.id;

    const [submission] = await db
      .insert(loanPaymentSubmissions)
      .values({
        loanId: paymentLoanId,
        submittedByUserId: requesterId,
        borrowerId,
        status: "pending",
        amount: "1000",
        paidDate: new Date("2026-05-01T00:00:00.000Z"),
        purpose: "next_due",
        receipts: [
          {
            imageUrl: `storage:uploads/${requesterId}/bss-receipt.jpg`,
            extractedData: null,
          },
        ],
        outstandingAtSubmit: "105000",
        version: 1,
      })
      .returning();
    submissionId = submission.id;
  });

  afterAll(async () => {
    const loanIds = [approvedLoanId, paymentLoanId].filter(
      (id): id is number => typeof id === "number" && id > 0,
    );
    if (paymentLoanId > 0) {
      await db
        .delete(loanPaymentSubmissions)
        .where(eq(loanPaymentSubmissions.loanId, paymentLoanId));
    }
    if (loanIds.length > 0) {
      const allocations = await db.query.loanInvestors.findMany({
        where: inArray(loanInvestors.loanId, loanIds),
        columns: { id: true },
      });
      const allocationIds = allocations.map((row) => row.id);
      if (allocationIds.length > 0) {
        await db
          .delete(receivedPayments)
          .where(inArray(receivedPayments.loanInvestorId, allocationIds));
        await db
          .delete(interestPeriods)
          .where(inArray(interestPeriods.loanInvestorId, allocationIds));
      }
      await db
        .delete(moneyAuditEvents)
        .where(inArray(moneyAuditEvents.loanId, loanIds));
      await db
        .delete(loanInvestors)
        .where(inArray(loanInvestors.loanId, loanIds));
      await db
        .update(loanRequests)
        .set({ approvedLoanId: null })
        .where(inArray(loanRequests.approvedLoanId, loanIds));
      await db.delete(loans).where(inArray(loans.id, loanIds));
    }
    if (requestId > 0) {
      await db.delete(loanRequests).where(eq(loanRequests.id, requestId));
    }
    if (borrowerId > 0) {
      await db.delete(borrowers).where(eq(borrowers.id, borrowerId));
    }
    const investorIds = [investorId, outsiderInvestorId].filter((id) => id > 0);
    if (investorIds.length > 0) {
      await db.delete(investors).where(inArray(investors.id, investorIds));
    }
    const userIds = [ownerId, requesterId, outsiderId].filter(Boolean);
    if (userIds.length > 0) {
      await db.delete(users).where(inArray(users.id, userIds));
    }
  });

  it("rejects approve when the investor is outside the workspace", async () => {
    const result = await approveLoanRequest({
      requestId,
      actorUserId: ownerId,
      body: {
        version: 1,
        investorData: [
          {
            investorId: outsiderInvestorId,
            amount: 50000,
            interestRate: 0,
            interestType: "rate",
            sentDate: "2026-01-15",
            receipts: [
              {
                imageUrl: "data:image/png;base64,iVBORw0KGgo=",
              },
            ],
          },
        ],
      },
    });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.status).toBe(403);
  });

  it("approves with proposed interest when the dialog sends rate 0", async () => {
    const result = await approveLoanRequest({
      requestId,
      actorUserId: ownerId,
      body: {
        version: 1,
        investorData: [
          {
            investorId,
            amount: 50000,
            interestRate: 0,
            interestType: "rate",
            sentDate: "2026-01-15",
            receipts: [
              {
                imageUrl: "data:image/png;base64,iVBORw0KGgo=",
              },
            ],
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    approvedLoanId = result.loanId;

    const allocation = await db.query.loanInvestors.findFirst({
      where: eq(loanInvestors.loanId, result.loanId),
      with: { interestPeriods: true },
    });
    expect(allocation).toBeTruthy();
    expect(Number.parseFloat(String(allocation?.interestRate))).toBe(3);
    expect(allocation?.hasMultipleInterest).toBe(true);
    expect(allocation?.interestPeriods.length).toBe(1);
    expect(
      Number.parseFloat(String(allocation?.interestPeriods[0]?.interestRate)),
    ).toBe(3);

    const request = await db.query.loanRequests.findFirst({
      where: eq(loanRequests.id, requestId),
    });
    expect(request?.status).toBe("approved");
    expect(request?.approvedLoanId).toBe(result.loanId);
  });

  it("confirm links interest periods even when the client omits period ids", async () => {
    const result = await confirmPaymentSubmission({
      submissionId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: paymentAllocationId,
            amount: 1000,
            interestPeriodId: null,
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.submission.status).toBe("confirmed");

    const payments = await db.query.receivedPayments.findMany({
      where: eq(receivedPayments.loanInvestorId, paymentAllocationId),
    });
    const fromSubmission = payments.filter(
      (row) => row.sourceSubmissionId === submissionId,
    );
    expect(fromSubmission.length).toBeGreaterThan(0);
    expect(fromSubmission[0]?.interestPeriodId).toBe(paymentPeriodId);

    const stale = await confirmPaymentSubmission({
      submissionId,
      ownerUserId: ownerId,
      body: { version: 1 },
    });
    expect(stale.ok).toBe(false);
    if (stale.ok) return;
    expect(stale.status).toBe(409);
  });
});
