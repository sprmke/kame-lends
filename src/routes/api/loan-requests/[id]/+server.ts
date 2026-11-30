import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import { loanRequests } from "$lib/server/db/schema";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { hasLoanRequestViewAccess } from "$lib/server/loan-requests/access";
import { updateLoanRequest } from "$lib/server/loan-requests/mutations";
import { publicJsonError } from "$lib/server/http-error";

export const GET: RequestHandler = async (event) => {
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

    if (!(await hasLoanRequestViewAccess(requestId, userId))) {
      return json({ error: "Not found" }, { status: 404 });
    }

    const row = await db.query.loanRequests.findFirst({
      where: eq(loanRequests.id, requestId),
    });
    if (!row) {
      return json({ error: "Not found" }, { status: 404 });
    }

    return json(row);
  } catch (error) {
    console.error("Error fetching loan request:", error);
    return json({ error: "Failed to fetch loan request" }, { status: 500 });
  }
};

export const PATCH: RequestHandler = async (event) => {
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
    const updated = await updateLoanRequest({
      requestId,
      requesterUserId: userId,
      body,
    });
    if (!updated.ok) {
      return json({ error: updated.error }, { status: updated.status });
    }

    return json(updated.request);
  } catch (error) {
    console.error("Error updating loan request:", error);
    return json(publicJsonError("Failed to update loan request", error), {
      status: 500,
    });
  }
};
