import { redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import {
  SHOW_BORROWER_PAYMENTS_UI,
  SHOW_LOAN_REQUESTS_UI,
} from "$lib/feature-flags";
import { listLoanRequestsForUser } from "$lib/server/loan-requests/list";
import type { LoanRequestStatus } from "$lib/loan-requests/state";
import { and, desc, eq, isNull, type SQL } from "drizzle-orm";
import { db } from "$lib/server/db";
import { loanPaymentSubmissions, loans } from "$lib/server/db/schema";

async function loadPaymentSubmissionsForReview(
  ownerUserId: string,
  status: string,
) {
  const predicates: SQL[] = [
    eq(loans.userId, ownerUserId),
    isNull(loans.deletedAt),
  ];
  if (status !== "all") {
    const allowed = ["pending", "confirmed", "rejected", "withdrawn"] as const;
    const pick = allowed.includes(status as (typeof allowed)[number])
      ? (status as (typeof allowed)[number])
      : "pending";
    predicates.push(eq(loanPaymentSubmissions.status, pick));
  }
  return db
    .select({
      id: loanPaymentSubmissions.id,
      loanId: loanPaymentSubmissions.loanId,
      amount: loanPaymentSubmissions.amount,
      paidDate: loanPaymentSubmissions.paidDate,
      status: loanPaymentSubmissions.status,
      purpose: loanPaymentSubmissions.purpose,
      submittedAt: loanPaymentSubmissions.createdAt,
      version: loanPaymentSubmissions.version,
      loanName: loans.loanName,
    })
    .from(loanPaymentSubmissions)
    .innerJoin(loans, eq(loans.id, loanPaymentSubmissions.loanId))
    .where(and(...predicates))
    .orderBy(desc(loanPaymentSubmissions.createdAt));
}

export const load: PageServerLoad = async ({ locals, url }) => {
  const session = locals.session;
  if (!session?.user?.id) {
    throw redirect(303, "/signin");
  }
  if (!SHOW_LOAN_REQUESTS_UI && !SHOW_BORROWER_PAYMENTS_UI) {
    throw redirect(303, "/dashboard");
  }

  const userId = session.user.id;
  const statusRaw = url.searchParams.get("status") ?? "pending";
  const tab = url.searchParams.get("tab") ?? "requests";

  let statusList: LoanRequestStatus[] | null;
  if (statusRaw === "all") {
    statusList = null;
  } else if (statusRaw === "pending") {
    statusList = ["pending", "accepted"];
  } else {
    statusList = [statusRaw as LoanRequestStatus];
  }

  const loanRequests =
    SHOW_LOAN_REQUESTS_UI && (tab === "requests" || !SHOW_BORROWER_PAYMENTS_UI)
      ? await listLoanRequestsForUser(userId, {
          role: "approver",
          status: statusList,
        })
      : [];

  const paymentSubmissions =
    SHOW_BORROWER_PAYMENTS_UI && (tab === "payments" || !SHOW_LOAN_REQUESTS_UI)
      ? await loadPaymentSubmissionsForReview(userId, statusRaw)
      : [];

  return {
    showLoanRequests: SHOW_LOAN_REQUESTS_UI,
    showPayments: SHOW_BORROWER_PAYMENTS_UI,
    loanRequests,
    paymentSubmissions,
    statusFilter: statusRaw,
    tab,
  };
};
