import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import {
  SHOW_BORROWER_PAYMENTS_UI,
  SHOW_LOAN_REQUESTS_UI,
} from "$lib/feature-flags";
import { countPendingReviewItems } from "$lib/server/loan-requests/access";

export const GET: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    if (!SHOW_LOAN_REQUESTS_UI && !SHOW_BORROWER_PAYMENTS_UI) {
      return json({
        loanRequests: 0,
        paymentSubmissions: 0,
        total: 0,
      });
    }

    const counts = await countPendingReviewItems(userId);
    const loanRequests = SHOW_LOAN_REQUESTS_UI ? counts.loanRequests : 0;
    const paymentSubmissions = SHOW_BORROWER_PAYMENTS_UI
      ? counts.paymentSubmissions
      : 0;

    return json({
      loanRequests,
      paymentSubmissions,
      total: loanRequests + paymentSubmissions,
    });
  } catch (error) {
    console.error("Error fetching review counts:", error);
    return json({ error: "Failed to fetch review counts" }, { status: 500 });
  }
};
