import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { canEditPaymentSubmission } from "$lib/server/payment-submissions/access";
import { updatePaymentSubmission } from "$lib/server/payment-submissions/mutations";
import { getPaymentSubmissionForViewer } from "$lib/server/payment-submissions/confirm";

export const GET: RequestHandler = async (event) => {
  const session = await getSession(event);
  if (!session?.user?.id) {
    return json({ error: "Unauthorized" }, { status: 401 });
  }

  const submissionId = parseIdParam(event.params.id);
  if (submissionId === null) {
    return json({ error: "Invalid id." }, { status: 400 });
  }

  const result = await getPaymentSubmissionForViewer(
    submissionId,
    session.user.id,
  );
  if (!result.ok) {
    return json({ error: result.error }, { status: result.status });
  }
  return json({ submission: result.submission });
};

export const PATCH: RequestHandler = async (event) => {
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
  const result = await updatePaymentSubmission({
    submissionId,
    submitterUserId: session.user.id,
    body,
  });
  if (!result.ok) {
    return json({ error: result.error }, { status: result.status });
  }
  return json({ submission: result.submission });
};
