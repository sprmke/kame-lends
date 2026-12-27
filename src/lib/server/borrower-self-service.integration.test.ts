import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq, inArray, sql } from "drizzle-orm";
import { db } from "$lib/server/db";
import {
  borrowers,
  interestPeriods,
  investors,
  loanInvestors,
  loanPaymentSubmissions,
  loanRequests,
  loanWitnesses,
  loans,
  moneyAuditEvents,
  receivedPayments,
  users,
  witnesses,
} from "$lib/server/db/schema";
import { approveLoanRequest } from "$lib/server/loan-requests/approve";
import { confirmPaymentSubmission } from "$lib/server/payment-submissions/confirm";
import { lockLoanForPayment } from "$lib/server/payments/record-received-payments";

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
  let paymentLoanId = 0;
  let paymentAllocationId = 0;
  let paymentPeriodId = 0;
  let submissionId = 0;
  let secondRequesterId = "";
  let linkedUserId = "";
  let secondInvestorId = 0;
  let agentInvestorId = 0;
  let agentAllocationId = 0;
  let agentPeriodId = 0;
  let linkedBorrowerId = 0;
  let linkedRequestId = 0;
  let witnessRequestId = 0;
  let ownWitnessId = 0;
  let outsiderWitnessId = 0;
  let capLoanId = 0;
  let smallAllocationId = 0;
  let largeAllocationId = 0;
  let smallPeriodId = 0;
  let siblingAllocationId = 0;
  let largePeriodId = 0;

  async function createSubmission(loanId: number, amount: string) {
    const [row] = await db
      .insert(loanPaymentSubmissions)
      .values({
        loanId,
        submittedByUserId: requesterId,
        borrowerId,
        status: "pending",
        amount,
        paidDate: new Date("2026-05-01T00:00:00.000Z"),
        purpose: "next_due",
        receipts: [
          {
            imageUrl: `storage:uploads/${requesterId}/bss-receipt.jpg`,
            extractedData: null,
          },
        ],
        outstandingAtSubmit: amount,
        version: 1,
      })
      .returning();
    return row.id;
  }

  async function paymentsFromSubmission(id: number) {
    return db.query.receivedPayments.findMany({
      where: eq(receivedPayments.sourceSubmissionId, id),
    });
  }

  function firstRowNumber(result: unknown): number {
    const rows = Array.isArray(result)
      ? result
      : (result as { rows: unknown[] }).rows;
    return Number((rows[0] as { n: number | string }).n);
  }

  const approveBody = (version: number, witnessIds?: number[]) => ({
    version,
    investorData: [
      {
        investorId,
        amount: 50000,
        interestRate: 0,
        interestType: "rate",
        sentDate: "2026-01-15",
        receipts: [{ imageUrl: "data:image/png;base64,iVBORw0KGgo=" }],
      },
    ],
    ...(witnessIds ? { loanEdits: { witnessIds } } : {}),
  });

  beforeAll(async () => {
    ownerId = `bss-owner-${tag}`;
    requesterId = `bss-requester-${tag}`;
    outsiderId = `bss-outsider-${tag}`;
    secondRequesterId = `bss-requester2-${tag}`;
    linkedUserId = `bss-linked-${tag}`;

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
      {
        id: secondRequesterId,
        name: "BSS Second Requester",
        email: `bss-requester2-${tag}@example.test`,
        role: "investor",
      },
      {
        id: linkedUserId,
        name: "BSS Linked User",
        email: `bss-linked-${tag}@example.test`,
        role: "investor",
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

    const [secondInvestor] = await db
      .insert(investors)
      .values({
        userId: ownerId,
        name: "BSS Second Investor",
        email: `bss-investor2-${tag}@example.test`,
      })
      .returning();
    secondInvestorId = secondInvestor.id;

    const [agentInvestor] = await db
      .insert(investors)
      .values({
        userId: ownerId,
        name: "BSS Agent",
        email: `bss-agent-${tag}@example.test`,
      })
      .returning();
    agentInvestorId = agentInvestor.id;

    const [linkedBorrower] = await db
      .insert(borrowers)
      .values({
        userId: ownerId,
        borrowerUserId: linkedUserId,
        name: "BSS Linked Contact",
        email: `bss-requester2-${tag}@example.test`,
      })
      .returning();
    linkedBorrowerId = linkedBorrower.id;

    const [ownWitness] = await db
      .insert(witnesses)
      .values({ userId: ownerId, name: `BSS Own Witness ${tag}` })
      .returning();
    ownWitnessId = ownWitness.id;
    const [outsiderWitness] = await db
      .insert(witnesses)
      .values({ userId: outsiderId, name: `BSS Outsider Witness ${tag}` })
      .returning();
    outsiderWitnessId = outsiderWitness.id;

    const requestRows = await db
      .insert(loanRequests)
      .values(
        [secondRequesterId, requesterId].map((requester, index) => ({
          workspaceOwnerUserId: ownerId,
          requesterUserId: requester,
          status: "pending" as const,
          loanName: `BSS Extra Request ${index} ${tag}`,
          type: "Lot Title" as const,
          dueDate: new Date("2027-12-31T00:00:00.000Z"),
          requestedAmount: "50000",
          proposedInterestType: "rate" as const,
          proposedInterestRate: "3",
          payload: {},
          version: 1,
        })),
      )
      .returning();
    linkedRequestId = requestRows[0].id;
    witnessRequestId = requestRows[1].id;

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

    const [capLoan] = await db
      .insert(loans)
      .values({
        userId: ownerId,
        borrowerId,
        loanName: `BSS Cap Loan ${tag}`,
        type: "Lot Title",
        dueDate: new Date("2027-12-31T00:00:00.000Z"),
        status: "Fully Funded",
      })
      .returning();
    capLoanId = capLoan.id;

    const capAllocations = await db
      .insert(loanInvestors)
      .values([
        {
          loanId: capLoanId,
          investorId,
          amount: "10000",
          interestRate: "5",
          interestType: "rate",
          sentDate: new Date("2026-01-15T00:00:00.000Z"),
          isPaid: true,
          hasMultipleInterest: true,
        },
        {
          loanId: capLoanId,
          investorId: secondInvestorId,
          amount: "100000",
          interestRate: "5",
          interestType: "rate",
          sentDate: new Date("2026-01-15T00:00:00.000Z"),
          isPaid: true,
          hasMultipleInterest: true,
        },
        {
          loanId: capLoanId,
          investorId,
          amount: "1000",
          interestRate: "5",
          interestType: "rate",
          sentDate: new Date("2026-02-15T00:00:00.000Z"),
          isPaid: true,
          hasMultipleInterest: true,
        },
        {
          loanId: capLoanId,
          investorId: agentInvestorId,
          amount: "0",
          interestRate: "1",
          interestType: "rate",
          sentDate: new Date("2026-01-15T00:00:00.000Z"),
          isPaid: true,
          hasMultipleInterest: true,
        },
      ])
      .returning();
    smallAllocationId = capAllocations[0].id;
    largeAllocationId = capAllocations[1].id;
    siblingAllocationId = capAllocations[2].id;
    agentAllocationId = capAllocations[3].id;

    const capPeriods = await db
      .insert(interestPeriods)
      .values(
        [
          { loanInvestorId: smallAllocationId, rate: "5" },
          { loanInvestorId: largeAllocationId, rate: "5" },
          { loanInvestorId: agentAllocationId, rate: "1" },
        ].map(({ loanInvestorId, rate }) => ({
          loanInvestorId,
          dueDate: new Date("2026-06-30T00:00:00.000Z"),
          interestRate: rate,
          interestType: "rate" as const,
          status: "Pending" as const,
        })),
      )
      .returning();
    smallPeriodId = capPeriods[0].id;
    largePeriodId = capPeriods[1].id;
    agentPeriodId = capPeriods[2].id;
  });

  afterAll(async () => {
    const ownerLoans = await db.query.loans.findMany({
      where: eq(loans.userId, ownerId),
      columns: { id: true },
    });
    const loanIds = ownerLoans.map((row) => row.id);
    if (loanIds.length > 0) {
      await db
        .delete(loanPaymentSubmissions)
        .where(inArray(loanPaymentSubmissions.loanId, loanIds));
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
    const requestIds = [requestId, linkedRequestId, witnessRequestId].filter(
      (id) => id > 0,
    );
    if (requestIds.length > 0) {
      await db.delete(loanRequests).where(inArray(loanRequests.id, requestIds));
    }
    await db
      .delete(witnesses)
      .where(inArray(witnesses.userId, [ownerId, outsiderId]));
    await db.delete(borrowers).where(eq(borrowers.userId, ownerId));
    const investorIds = [
      investorId,
      outsiderInvestorId,
      secondInvestorId,
      agentInvestorId,
    ].filter((id) => id > 0);
    if (investorIds.length > 0) {
      await db.delete(investors).where(inArray(investors.id, investorIds));
    }
    const userIds = [
      ownerId,
      requesterId,
      outsiderId,
      secondRequesterId,
      linkedUserId,
    ].filter(Boolean);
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

  it("returns not found when another owner approves or confirms", async () => {
    const approve = await approveLoanRequest({
      requestId: witnessRequestId,
      actorUserId: outsiderId,
      body: approveBody(1),
    });
    expect(approve).toMatchObject({ ok: false, status: 404 });

    const pendingId = await createSubmission(paymentLoanId, "500");
    const confirm = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: outsiderId,
      body: { version: 1 },
    });
    expect(confirm).toMatchObject({ ok: false, status: 404 });
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(0);
  });

  it("approve keeps only witnesses from the owner's workspace", async () => {
    const result = await approveLoanRequest({
      requestId: witnessRequestId,
      actorUserId: ownerId,
      body: approveBody(1, [outsiderWitnessId, ownWitnessId]),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const linked = await db.query.loanWitnesses.findMany({
      where: eq(loanWitnesses.loanId, result.loanId),
    });
    expect(linked.map((row) => row.witnessId)).toEqual([ownWitnessId]);
  });

  it("approve keeps an existing borrower contact link", async () => {
    const result = await approveLoanRequest({
      requestId: linkedRequestId,
      actorUserId: ownerId,
      body: approveBody(1),
    });
    expect(result).toMatchObject({ ok: false, status: 409 });

    const contact = await db.query.borrowers.findFirst({
      where: eq(borrowers.id, linkedBorrowerId),
    });
    expect(contact?.borrowerUserId).toBe(linkedUserId);

    const request = await db.query.loanRequests.findFirst({
      where: eq(loanRequests.id, linkedRequestId),
    });
    expect(request?.status).toBe("pending");
    expect(request?.approvedLoanId).toBeNull();
  });

  it("confirm refuses a split row linked to another loan's interest period", async () => {
    const pendingId = await createSubmission(capLoanId, "500");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: largeAllocationId,
            amount: 500,
            interestPeriodId: paymentPeriodId,
          },
        ],
      },
    });
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(0);
  });

  it("confirm refuses a split row over the lender's remaining balance", async () => {
    const pendingId = await createSubmission(capLoanId, "20000");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: smallAllocationId,
            amount: 500,
            interestPeriodId: smallPeriodId,
          },
          {
            loanInvestorId: smallAllocationId,
            amount: 19500,
            interestPeriodId: null,
          },
        ],
      },
    });
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(0);
  });

  it("confirm refuses a split row over the period's remaining interest", async () => {
    const pendingId = await createSubmission(capLoanId, "6000");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: largeAllocationId,
            amount: 6000,
            interestPeriodId: largePeriodId,
          },
        ],
      },
    });
    expect(result).toMatchObject({ ok: false, status: 400 });
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(0);

    const submission = await db.query.loanPaymentSubmissions.findFirst({
      where: eq(loanPaymentSubmissions.id, pendingId),
    });
    expect(submission?.status).toBe("pending");
  });

  it("confirm writes a period row onto the lender's allocation that owns the period", async () => {
    const pendingId = await createSubmission(capLoanId, "50");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: siblingAllocationId,
            amount: 50,
            interestPeriodId: smallPeriodId,
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    const written = await paymentsFromSubmission(pendingId);
    expect(
      written.map((row) => [row.loanInvestorId, row.interestPeriodId]),
    ).toEqual([[smallAllocationId, smallPeriodId]]);
  });

  it("confirm accepts interest for a zero-capital agent", async () => {
    const pendingId = await createSubmission(capLoanId, "500");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: agentAllocationId,
            amount: 500,
            interestPeriodId: agentPeriodId,
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(1);
  });

  it("confirm ignores soft-deleted payments in the lender's balance", async () => {
    await db.insert(receivedPayments).values({
      loanInvestorId: smallAllocationId,
      interestPeriodId: null,
      amount: "11500",
      receivedDate: new Date("2026-03-01T00:00:00.000Z"),
      deletedAt: new Date("2026-03-02T00:00:00.000Z"),
    });

    const pendingId = await createSubmission(capLoanId, "500");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: smallAllocationId,
            amount: 500,
            interestPeriodId: smallPeriodId,
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    const written = await paymentsFromSubmission(pendingId);
    expect(written.map((row) => row.interestPeriodId)).toEqual([smallPeriodId]);
  });
  it("confirm ignores a period's payments that sit on a soft-deleted allocation", async () => {
    const [removedAllocation] = await db
      .insert(loanInvestors)
      .values({
        loanId: capLoanId,
        investorId: secondInvestorId,
        amount: "100000",
        interestRate: "5",
        interestType: "rate",
        sentDate: new Date("2026-01-15T00:00:00.000Z"),
        isPaid: true,
        hasMultipleInterest: true,
        deletedAt: new Date("2026-03-02T00:00:00.000Z"),
      })
      .returning();
    await db.insert(receivedPayments).values({
      loanInvestorId: removedAllocation.id,
      interestPeriodId: largePeriodId,
      amount: "5000",
      receivedDate: new Date("2026-03-01T00:00:00.000Z"),
    });

    const pendingId = await createSubmission(capLoanId, "5000");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: largeAllocationId,
            amount: 5000,
            interestPeriodId: largePeriodId,
          },
        ],
      },
    });
    expect(result.ok).toBe(true);
    const written = await paymentsFromSubmission(pendingId);
    expect(
      written.map((row) => [row.loanInvestorId, row.interestPeriodId]),
    ).toEqual([[largeAllocationId, largePeriodId]]);
  });

  it("confirm counts earlier split rows against the lender's balance", async () => {
    const [splitLoan] = await db
      .insert(loans)
      .values({
        userId: ownerId,
        borrowerId,
        loanName: `BSS Split Loan ${tag}`,
        type: "Lot Title",
        dueDate: new Date("2027-12-31T00:00:00.000Z"),
        status: "Fully Funded",
      })
      .returning();
    const [firstLender] = await db
      .insert(loanInvestors)
      .values(
        [investorId, secondInvestorId].map((lenderId) => ({
          loanId: splitLoan.id,
          investorId: lenderId,
          amount: "1000",
          interestRate: "10",
          interestType: "rate" as const,
          sentDate: new Date("2026-01-15T00:00:00.000Z"),
          isPaid: true,
          hasMultipleInterest: true,
        })),
      )
      .returning();
    const [firstPeriod] = await db
      .insert(interestPeriods)
      .values({
        loanInvestorId: firstLender.id,
        dueDate: new Date("2026-06-30T00:00:00.000Z"),
        interestRate: "10",
        interestType: "rate",
        status: "Pending",
      })
      .returning();

    const pendingId = await createSubmission(splitLoan.id, "1101");
    const result = await confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: firstLender.id,
            amount: 100,
            interestPeriodId: firstPeriod.id,
          },
          {
            loanInvestorId: firstLender.id,
            amount: 1001,
            interestPeriodId: null,
          },
        ],
      },
    });
    expect(result).toMatchObject({
      ok: false,
      status: 400,
      error: "This exceeds the lender's remaining balance (1000.00).",
    });
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(0);
  });

  it("confirm returns a conflict when the submission was confirmed while it waited for the loan lock", async () => {
    const [raceLoan] = await db
      .insert(loans)
      .values({
        userId: ownerId,
        borrowerId,
        loanName: `BSS Race Loan ${tag}`,
        type: "Lot Title",
        dueDate: new Date("2027-12-31T00:00:00.000Z"),
        status: "Fully Funded",
      })
      .returning();
    const [raceAllocation] = await db
      .insert(loanInvestors)
      .values({
        loanId: raceLoan.id,
        investorId,
        amount: "1000",
        interestRate: "0",
        interestType: "rate",
        sentDate: new Date("2026-01-15T00:00:00.000Z"),
        isPaid: true,
      })
      .returning();
    const pendingId = await createSubmission(raceLoan.id, "1000");

    let releaseLock = () => {};
    const lockReleased = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });
    let lockTaken: (holderPid: number) => void = () => {};
    const lockHeld = new Promise<number>((resolve) => {
      lockTaken = resolve;
    });
    const firstConfirm = db.transaction(async (tx) => {
      await lockLoanForPayment(tx, raceLoan.id);
      lockTaken(
        firstRowNumber(await tx.execute(sql`select pg_backend_pid() as n`)),
      );
      await lockReleased;
      await tx.insert(receivedPayments).values({
        loanInvestorId: raceAllocation.id,
        interestPeriodId: null,
        amount: "1000",
        receivedDate: new Date("2026-05-01T00:00:00.000Z"),
        sourceSubmissionId: pendingId,
      });
      await tx
        .update(loanPaymentSubmissions)
        .set({ status: "confirmed", version: 2, decidedAt: new Date() })
        .where(eq(loanPaymentSubmissions.id, pendingId));
    });
    const holderPid = await lockHeld;

    const secondConfirm = confirmPaymentSubmission({
      submissionId: pendingId,
      ownerUserId: ownerId,
      body: {
        version: 1,
        split: [
          {
            loanInvestorId: raceAllocation.id,
            amount: 1000,
            interestPeriodId: null,
          },
        ],
      },
    });
    let secondWaited = false;
    try {
      for (let attempt = 0; attempt < 250 && !secondWaited; attempt += 1) {
        secondWaited =
          firstRowNumber(
            await db.execute(
              sql`select count(*)::int as n from pg_stat_activity where ${holderPid}::int = any(pg_blocking_pids(pid))`,
            ),
          ) > 0;
        if (!secondWaited) {
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
      }
    } finally {
      releaseLock();
      await firstConfirm;
    }
    expect(secondWaited).toBe(true);

    expect(await secondConfirm).toMatchObject({ ok: false, status: 409 });
    expect(await paymentsFromSubmission(pendingId)).toHaveLength(1);
  });
});
