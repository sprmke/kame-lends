import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { previewPaymentSubmission } from "$lib/server/payment-submissions/mutations";

export const GET: RequestHandler = async (event) => {
  const session = await getSession(event);
  if (!session?.user?.id) {
    return json({ error: "Unauthorized" }, { status: 401 });
  }

  const loanId = parseIdParam(event.params.id);
  if (loanId === null) {
    return json({ error: "Invalid loan ID." }, { status: 400 });
  }

  const url = event.url;
  const amountRaw = url.searchParams.get("amount");
  const dateRaw = url.searchParams.get("date");
  const purpose = url.searchParams.get("purpose") ?? undefined;

  const amount =
    amountRaw != null && amountRaw !== ""
      ? Number.parseFloat(amountRaw)
      : undefined;
  let paidDate: Date | undefined;
  if (dateRaw) {
    const parsed = new Date(dateRaw);
    if (!Number.isNaN(parsed.getTime())) paidDate = parsed;
  }

  const result = await previewPaymentSubmission({
    loanId,
    userId: session.user.id,
    amount,
    paidDate,
    purpose,
  });
  if (!result.ok) {
    return json({ error: result.error }, { status: result.status });
  }

  return json({
    outstanding: result.outstanding,
    remainingAfter: result.remainingAfter,
    pendingHeld: result.pendingHeld,
  });
};
