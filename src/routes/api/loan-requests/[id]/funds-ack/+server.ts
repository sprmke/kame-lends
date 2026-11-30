import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { and, eq } from "drizzle-orm";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { db } from "$lib/server/db";
import { loanRequests } from "$lib/server/db/schema";
import { canTransition } from "$lib/loan-requests/state";
import { enqueueJob } from "$lib/server/jobs/queue";

/** Borrower acknowledgement after approval: received or not received. */
export const POST: RequestHandler = async (event) => {
  const session = await getSession(event);
  const userId = session?.user?.id;
  if (!userId) return json({ error: "Unauthorized" }, { status: 401 });

  const requestId = parseIdParam(event.params.id);
  if (requestId === null) {
    return json({ error: "Invalid request ID." }, { status: 400 });
  }

  const body = await event.request.json().catch(() => ({}));
  const disputed = body?.status === "disputed" || body?.received === false;
  const action = disputed ? "dispute_funds" : "acknowledge_funds";

  const existing = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, requestId),
  });
  if (!existing || existing.requesterUserId !== userId) {
    return json({ error: "Not found" }, { status: 404 });
  }
  if (!canTransition(existing.status, action)) {
    return json(
      { error: "Funds can only be acknowledged on an approved request." },
      { status: 409 },
    );
  }

  const patch = disputed
    ? { fundsDisputedAt: new Date(), updatedAt: new Date() }
    : {
        fundsAcknowledgedAt: new Date(),
        fundsDisputedAt: null,
        updatedAt: new Date(),
      };

  const updated = await db
    .update(loanRequests)
    .set(patch)
    .where(
      and(
        eq(loanRequests.id, existing.id),
        eq(loanRequests.status, "approved"),
      ),
    )
    .returning();
  if (updated.length === 0) {
    return json({ error: "Not found" }, { status: 404 });
  }

  if (disputed) {
    await enqueueJob({
      kind: "loan_request.notify",
      payload: {
        requestId: existing.id,
        event: "funds_disputed",
        version: existing.version,
        actorUserId: userId,
      },
      dedupeKey: `loan_request:${existing.id}:funds_disputed:${existing.version}`,
    });
  }

  return json({ ok: true, request: updated[0] });
};
