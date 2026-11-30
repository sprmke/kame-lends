import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { approveLoanRequest } from "$lib/server/loan-requests/approve";
import {
  clearIdempotencyOnError,
  runIdempotentPost,
} from "$lib/server/loan-requests/idempotent-post";
import { publicJsonError } from "$lib/server/http-error";

export const POST: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    const requestId = parseIdParam(event.params.id);
    if (requestId === null) {
      return json({ error: "Invalid loan request id" }, { status: 400 });
    }

    const body = await event.request.json();
    const route = `POST /api/loan-requests/${requestId}/approve`;

    const response = await runIdempotentPost(event, userId, route, async () => {
      const result = await approveLoanRequest({
        requestId,
        actorUserId: userId,
        actorEmail: session.user?.email,
        body,
        event,
      });
      if (!result.ok) {
        const payload: Record<string, unknown> = { error: result.error };
        if (result.clash) payload.clash = result.clash;
        return { status: result.status, body: payload };
      }

      try {
        const { scheduleDrain } =
          await import("$lib/server/jobs/after-response");
        scheduleDrain(event);
      } catch {
        /* best-effort */
      }

      return { status: 200, body: { loanId: result.loanId } };
    });
    return response;
  } catch (error) {
    console.error("Error approving loan request:", error);
    await clearIdempotencyOnError(event.request);
    return json(publicJsonError("Failed to approve loan request", error), {
      status: 500,
    });
  }
};
