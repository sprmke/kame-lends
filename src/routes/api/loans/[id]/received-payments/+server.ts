import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { eq } from "drizzle-orm";
import { parseIdParam } from "$lib/server/route-params";
import { idempotencyKeys } from "$lib/server/db/schema";
import { getSession } from "$lib/server/session";
import { db } from "$lib/server/db";
import { assertLoanAdmin } from "$lib/server/route-auth";
import {
  claimIdempotencyKey,
  findIdempotentResponse,
  idempotencyKeyOf,
  rememberIdempotentResponse,
} from "$lib/server/idempotency";
import { recordReceivedPayment } from "$lib/server/payments/record-received-payments";

export const POST: RequestHandler = async (event) => {
  const { params, request } = event;
  try {
    const session = await getSession(event);
    if (!session?.user?.id) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    const loanId = parseIdParam(params.id);
    if (loanId === null) {
      return json({ error: "Invalid loan ID." }, { status: 400 });
    }
    const idempotencyKey = idempotencyKeyOf(request);
    const idempotencyRoute = `POST /api/loans/${loanId}/received-payments`;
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
    const authError = await assertLoanAdmin(loanId, session.user.id);
    if (authError) return authError;

    const body = await request.json();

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

    const result = await recordReceivedPayment({
      loanId,
      actorUserId: session.user.id,
      actorEmail: session.user.email ?? undefined,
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
        201,
        { success: true },
      );
    }

    return json({ success: true }, { status: 201 });
  } catch (error) {
    console.error("Error adding received payment:", error);
    try {
      const key = idempotencyKeyOf(event.request);
      if (key) {
        await db.delete(idempotencyKeys).where(eq(idempotencyKeys.key, key));
      }
    } catch {
      /* cleanup is best-effort */
    }
    return json({ error: "Failed to add received payment." }, { status: 500 });
  }
};
