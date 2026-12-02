import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { eq } from "drizzle-orm";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { db } from "$lib/server/db";
import { idempotencyKeys } from "$lib/server/db/schema";
import {
  claimIdempotencyKey,
  findIdempotentResponse,
  idempotencyKeyOf,
  rememberIdempotentResponse,
} from "$lib/server/idempotency";
import { canConfirmPaymentSubmission } from "$lib/server/payment-submissions/access";
import { confirmPaymentSubmission } from "$lib/server/payment-submissions/confirm";

export const POST: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    if (!session?.user?.id) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    const submissionId = parseIdParam(event.params.id);
    if (submissionId === null) {
      return json({ error: "Invalid id." }, { status: 400 });
    }

    const idempotencyKey = idempotencyKeyOf(event.request);
    const idempotencyRoute = `POST /api/payment-submissions/${submissionId}/confirm`;
    if (idempotencyKey) {
      const replay = await findIdempotentResponse(
        idempotencyKey,
        session.user.id,
        idempotencyRoute,
      );
      if (replay) {
        return json(replay.body as Record<string, unknown>, {
          status: replay.status,
        });
      }
    }

    if (!(await canConfirmPaymentSubmission(submissionId, session.user.id))) {
      return json({ error: "Not found" }, { status: 404 });
    }

    if (idempotencyKey) {
      const claimed = await claimIdempotencyKey(
        idempotencyKey,
        session.user.id,
        idempotencyRoute,
      );
      if (!claimed) {
        const replay = await findIdempotentResponse(
          idempotencyKey,
          session.user.id,
          idempotencyRoute,
        );
        return replay
          ? json(replay.body as Record<string, unknown>, {
              status: replay.status,
            })
          : json(
              { error: "This request is already in progress." },
              { status: 409 },
            );
      }
    }

    const body = await event.request.json();
    const result = await confirmPaymentSubmission({
      submissionId,
      ownerUserId: session.user.id,
      actorEmail: session.user.email,
      body,
      event,
    });
    if (!result.ok) {
      if (idempotencyKey) {
        try {
          await db
            .delete(idempotencyKeys)
            .where(eq(idempotencyKeys.key, idempotencyKey));
        } catch {
          /* best-effort */
        }
      }
      return json({ error: result.error }, { status: result.status });
    }

    if (idempotencyKey) {
      await rememberIdempotentResponse(
        idempotencyKey,
        session.user.id,
        idempotencyRoute,
        200,
        { submission: result.submission },
      );
    }

    return json({ submission: result.submission });
  } catch (error) {
    console.error("Confirm payment submission failed:", error);
    return json({ error: "Failed to confirm payment." }, { status: 500 });
  }
};
