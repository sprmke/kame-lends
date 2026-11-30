import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import {
  firstLoanRequestError,
  loanRequestRejectSchema,
} from "$lib/schemas/loan-request";
import { rejectLoanRequest } from "$lib/server/loan-requests/approve";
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

    const parsed = loanRequestRejectSchema.safeParse(
      await event.request.json(),
    );
    if (!parsed.success) {
      return json(
        { error: firstLoanRequestError(parsed.error) },
        { status: 400 },
      );
    }

    const result = await rejectLoanRequest({
      requestId,
      actorUserId: userId,
      reason: parsed.data.reason,
      version: parsed.data.version,
    });
    if (!result.ok) {
      return json({ error: result.error }, { status: result.status });
    }

    return json({ success: true });
  } catch (error) {
    console.error("Error rejecting loan request:", error);
    return json(publicJsonError("Failed to reject loan request", error), {
      status: 500,
    });
  }
};
