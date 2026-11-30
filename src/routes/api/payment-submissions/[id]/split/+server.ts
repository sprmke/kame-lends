import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { centavosToPesos } from "$lib/money/centavos";
import { canConfirmPaymentSubmission } from "$lib/server/payment-submissions/access";
import { proposeSplitForSubmission } from "$lib/server/payment-submissions/confirm";

export const GET: RequestHandler = async (event) => {
  const session = await getSession(event);
  if (!session?.user?.id) {
    return json({ error: "Unauthorized" }, { status: 401 });
  }

  const submissionId = parseIdParam(event.params.id);
  if (submissionId === null) {
    return json({ error: "Invalid id." }, { status: 400 });
  }

  if (!(await canConfirmPaymentSubmission(submissionId, session.user.id))) {
    return json({ error: "Not found" }, { status: 404 });
  }

  const amountRaw = event.url.searchParams.get("amount");
  const amountOverride =
    amountRaw != null && amountRaw !== ""
      ? Number.parseFloat(amountRaw)
      : undefined;

  const result = await proposeSplitForSubmission(
    submissionId,
    session.user.id,
    amountOverride,
  );
  if (!result.ok) {
    return json({ error: result.error }, { status: result.status });
  }

  return json({
    amount: centavosToPesos(result.amountC),
    split: result.rows.map((row) => ({
      loanInvestorId: row.loanInvestorId,
      investorId: row.investorId,
      investorName: row.investorName,
      interestPeriodId: row.interestPeriodId,
      amount: centavosToPesos(row.amountC),
    })),
  });
};
