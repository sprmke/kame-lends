import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import {
  firstPaymentSubmissionError,
  paymentSubmissionWithdrawSchema,
} from "$lib/schemas/payment-submission";
import { canEditPaymentSubmission } from "$lib/server/payment-submissions/access";
import { withdrawPaymentSubmission } from "$lib/server/payment-submissions/mutations";

export const POST: RequestHandler = async (event) => {
  const session = await getSession(event);
  if (!session?.user?.id) {
    return json({ error: "Unauthorized" }, { status: 401 });
  }

  const submissionId = parseIdParam(event.params.id);
  if (submissionId === null) {
    return json({ error: "Invalid id." }, { status: 400 });
  }

  if (!(await canEditPaymentSubmission(submissionId, session.user.id))) {
    return json({ error: "Not found" }, { status: 404 });
  }

  const body = await event.request.json();
  const parsed = paymentSubmissionWithdrawSchema.safeParse(body);
  if (!parsed.success) {
    return json(
      { error: firstPaymentSubmissionError(parsed.error) },
      { status: 400 },
    );
  }

  const result = await withdrawPaymentSubmission({
    submissionId,
    submitterUserId: session.user.id,
    version: parsed.data.version,
  });
  if (!result.ok) {
    return json({ error: result.error }, { status: result.status });
  }
  return json({ success: true });
};
