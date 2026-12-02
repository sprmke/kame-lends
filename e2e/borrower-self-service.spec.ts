import { test, expect, type Page } from "@playwright/test";
import {
  e2ePaymentReceipt,
  gotoApp,
  skipIfNoDatabase,
  switchE2ESession,
} from "./helpers";
import type { Borrower, Investor, LoanWithInvestors } from "$lib/types";

test.describe.configure({ mode: "serial", timeout: 240_000 });

const e2eSecret = process.env.E2E_AUTH_SECRET ?? "e2e-local-secret";

// eslint-disable-next-line no-empty-pattern
test.beforeEach(({}, testInfo) => {
  skipIfNoDatabase(testInfo);
});

async function cleanup(
  page: Page,
  ids: {
    loanId?: number;
    requestId?: number;
    submissionId?: number;
    investorId?: number;
    borrowerId?: number;
  },
  emails: string[],
) {
  const request = page.request;
  await switchE2ESession(request, undefined, page.context());
  if (ids.submissionId) {
    await request.post(
      `/api/payment-submissions/${ids.submissionId}/withdraw`,
      {
        data: { version: 1 },
      },
    );
  }
  if (ids.requestId) {
    await request.post(`/api/loan-requests/${ids.requestId}/withdraw`, {
      data: { version: 1 },
    });
  }
  if (ids.loanId) await request.delete(`/api/loans/${ids.loanId}`);
  if (emails.length > 0) {
    const response = await request.post("/api/e2e/cleanup", {
      headers: { "x-e2e-auth-secret": e2eSecret },
      data: { emails },
    });
    expect(response.ok(), await response.text()).toBeTruthy();
  }
  if (ids.investorId) await request.delete(`/api/investors/${ids.investorId}`);
  if (ids.borrowerId) await request.delete(`/api/borrowers/${ids.borrowerId}`);
}

test("request → approve → pay → confirm links money correctly", async ({
  page,
}) => {
  const request = page.request;
  const stamp = Date.now();
  const dueDate = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const periodDue = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);
  const borrowerEmail = `e2e-bss-bor-${stamp}@example.com`;
  const investorEmail = `e2e-bss-inv-${stamp}@example.com`;

  const ids: {
    loanId?: number;
    requestId?: number;
    submissionId?: number;
    investorId?: number;
    borrowerId?: number;
  } = {};

  const admin = await switchE2ESession(request, undefined, page.context());
  expect(admin.userId).toBeTruthy();

  const investorRes = await request.post("/api/investors", {
    data: {
      name: `E2E BSS Investor ${stamp}`,
      email: investorEmail,
      contactNumber: "09171234567",
    },
  });
  expect(investorRes.ok(), await investorRes.text()).toBeTruthy();
  const investor = (await investorRes.json()) as Investor;
  ids.investorId = investor.id;

  const borrowerRes = await request.post("/api/borrowers", {
    data: {
      name: `E2E BSS Borrower ${stamp}`,
      email: borrowerEmail,
      contactNumber: "09179876543",
    },
  });
  expect(borrowerRes.ok(), await borrowerRes.text()).toBeTruthy();
  const borrower = (await borrowerRes.json()) as Borrower;
  ids.borrowerId = borrower.id;

  try {
    const borSession = await switchE2ESession(
      request,
      borrowerEmail,
      page.context(),
    );
    expect(borSession.email?.toLowerCase()).toBe(borrowerEmail);

    const targetsRes = await request.get("/api/loan-requests/targets");
    expect(targetsRes.ok(), await targetsRes.text()).toBeTruthy();
    const targets = (await targetsRes.json()) as Array<{
      workspaceOwnerUserId: string;
      groupId: number | null;
    }>;
    const target = targets.find(
      (row) => row.workspaceOwnerUserId === admin.userId && row.groupId == null,
    );
    expect(
      target,
      "borrower should have a personal workspace target",
    ).toBeTruthy();

    const createReq = await request.post("/api/loan-requests", {
      headers: { "Idempotency-Key": `bss-req-${stamp}` },
      data: {
        workspaceOwnerUserId: admin.userId,
        loanName: `E2E BSS Request ${stamp}`,
        type: "Lot Title",
        dueDate,
        requestedAmount: 25000,
        proposedInterestType: "rate",
        proposedInterestRate: 4,
        payload: {
          proposedInterestPeriods: [
            {
              dueDate: periodDue,
              interestRate: 4,
              interestType: "rate",
            },
          ],
        },
      },
    });
    expect(createReq.ok(), await createReq.text()).toBeTruthy();
    const created = (await createReq.json()) as {
      id: number;
      version: number;
    };
    const requestId = created.id;
    const requestVersion = created.version ?? 1;
    expect(requestId).toBeTruthy();
    ids.requestId = requestId;

    await switchE2ESession(request, undefined, page.context());

    const reviewPage = await gotoApp(page, "/review?tab=requests");
    expect(reviewPage?.status()).toBe(200);
    await expect(
      page.getByText(`E2E BSS Request ${stamp}`).first(),
    ).toBeVisible({ timeout: 30_000 });

    const approveRes = await request.post(
      `/api/loan-requests/${requestId}/approve`,
      {
        headers: { "Idempotency-Key": `bss-approve-${stamp}` },
        data: {
          version: requestVersion,
          investorData: [
            {
              investorId: investor.id,
              amount: 25000,
              interestRate: 0,
              interestType: "rate",
              sentDate: new Date().toISOString().slice(0, 10),
              receipts: [e2ePaymentReceipt],
            },
          ],
        },
      },
    );
    expect(approveRes.ok(), await approveRes.text()).toBeTruthy();
    const approved = (await approveRes.json()) as { loanId: number };
    expect(approved.loanId).toBeTruthy();
    ids.loanId = approved.loanId;
    ids.requestId = undefined;

    const loanRes = await request.get(`/api/loans/${approved.loanId}`);
    expect(loanRes.ok(), await loanRes.text()).toBeTruthy();
    const loan = (await loanRes.json()) as LoanWithInvestors;
    expect(Number.parseFloat(String(loan.loanInvestors[0]?.interestRate))).toBe(
      4,
    );
    expect(loan.loanInvestors[0]?.hasMultipleInterest).toBe(true);
    expect(loan.loanInvestors[0]?.interestPeriods?.length ?? 0).toBeGreaterThan(
      0,
    );

    await switchE2ESession(request, borrowerEmail, page.context());
    const submitRes = await request.post(
      `/api/loans/${approved.loanId}/payment-submissions`,
      {
        headers: { "Idempotency-Key": `bss-pay-${stamp}` },
        data: {
          amount: 500,
          paidDate: new Date().toISOString().slice(0, 10),
          purpose: "next_due",
          receipts: [
            {
              imageUrl: `storage:uploads/${borSession.userId}/e2e-bss-${stamp}.jpg`,
            },
          ],
        },
      },
    );
    expect(submitRes.ok(), await submitRes.text()).toBeTruthy();
    const submitted = (await submitRes.json()) as {
      submission?: { id: number; version: number };
    };
    const submissionId = submitted.submission?.id;
    expect(submissionId).toBeTruthy();
    ids.submissionId = submissionId;

    await switchE2ESession(request, undefined, page.context());
    const splitRes = await request.get(
      `/api/payment-submissions/${submissionId}/split`,
    );
    expect(splitRes.ok(), await splitRes.text()).toBeTruthy();
    const splitPayload = (await splitRes.json()) as {
      split: Array<{
        loanInvestorId: number;
        amount: number;
        interestPeriodId: number | null;
      }>;
    };
    expect(splitPayload.split.length).toBeGreaterThan(0);
    expect(
      splitPayload.split.some((row) => row.interestPeriodId != null),
    ).toBeTruthy();

    const confirmRes = await request.post(
      `/api/payment-submissions/${submissionId}/confirm`,
      {
        headers: { "Idempotency-Key": `bss-confirm-${stamp}` },
        data: {
          version: submitted.submission?.version ?? 1,
          split: splitPayload.split.map((row) => ({
            loanInvestorId: row.loanInvestorId,
            amount: row.amount,
            interestPeriodId: row.interestPeriodId,
          })),
        },
      },
    );
    expect(confirmRes.ok(), await confirmRes.text()).toBeTruthy();
    ids.submissionId = undefined;

    const loanAfter = await request.get(`/api/loans/${approved.loanId}`);
    expect(loanAfter.ok(), await loanAfter.text()).toBeTruthy();
    const updated = (await loanAfter.json()) as LoanWithInvestors;
    const payments =
      updated.loanInvestors.flatMap((row) => row.receivedPayments ?? []) ?? [];
    expect(payments.length).toBeGreaterThan(0);
    expect(
      payments.some(
        (payment) =>
          Number.parseFloat(String(payment.amount)) === 500 &&
          payment.interestPeriodId != null,
      ),
    ).toBeTruthy();

    const paymentsPage = await gotoApp(page, `/review?tab=payments`);
    expect(paymentsPage?.status()).toBe(200);
  } finally {
    await cleanup(page, ids, [borrowerEmail, investorEmail]);
  }
});
