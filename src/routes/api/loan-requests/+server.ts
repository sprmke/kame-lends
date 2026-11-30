import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { publicJsonError } from "$lib/server/http-error";
import { createLoanRequest } from "$lib/server/loan-requests/mutations";
import {
  listLoanRequestsForUser,
  loanRequestListFilterFromUrl,
} from "$lib/server/loan-requests/list";
import {
  clearIdempotencyOnError,
  runIdempotentPost,
} from "$lib/server/loan-requests/idempotent-post";

export const GET: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    let filter;
    try {
      filter = loanRequestListFilterFromUrl(event.url);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Invalid query";
      return json({ error: message }, { status: 400 });
    }

    const requests = await listLoanRequestsForUser(userId, filter);
    return json(requests);
  } catch (error) {
    console.error("Error listing loan requests:", error);
    return json({ error: "Failed to list loan requests" }, { status: 500 });
  }
};

export const POST: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await event.request.json();

    return runIdempotentPost(
      event,
      userId,
      "POST /api/loan-requests",
      async () => {
        const created = await createLoanRequest({
          requesterUserId: userId,
          body,
        });
        if (!created.ok) {
          return { status: created.status, body: { error: created.error } };
        }
        return {
          status: 201,
          body: created.request as unknown as Record<string, unknown>,
        };
      },
    );
  } catch (error) {
    console.error("Error creating loan request:", error);
    await clearIdempotencyOnError(event.request);
    return json(publicJsonError("Failed to create loan request", error), {
      status: 500,
    });
  }
};
