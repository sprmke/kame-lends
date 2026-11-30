import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { db } from "$lib/server/db";
import { idempotencyKeys } from "$lib/server/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "$lib/server/session";
import { getCachedLoans } from "$lib/server/cached-data";
import {
  claimIdempotencyKey,
  findIdempotentResponse,
  idempotencyKeyOf,
  rememberIdempotentResponse,
} from "$lib/server/idempotency";
import { publicJsonError } from "$lib/server/http-error";
import { createLoan } from "$lib/server/loans/create-loan";

export const GET: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    return json(await getCachedLoans(userId, "list"));
  } catch (error) {
    console.error("Error fetching loans:", error);
    return json({ error: "Failed to fetch loans" }, { status: 500 });
  }
};

export const POST: RequestHandler = async (event) => {
  const request = event.request;
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }
    const idempotencyKey = idempotencyKeyOf(request);
    const idempotencyRoute = "POST /api/loans";
    if (idempotencyKey) {
      const replay = await findIdempotentResponse(
        idempotencyKey,
        userId,
        idempotencyRoute,
      );
      if (replay) {
        return json(replay.body as Record<string, unknown>, {
          status: replay.status,
        });
      }
    }

    const body = await request.json();

    if (idempotencyKey) {
      const claimed = await claimIdempotencyKey(
        idempotencyKey,
        userId,
        idempotencyRoute,
      );
      if (!claimed) {
        const replay = await findIdempotentResponse(
          idempotencyKey,
          userId,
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

    const created = await createLoan({
      ownerUserId: userId,
      actorUserId: userId,
      actorEmail: session.user?.email,
      body,
    });
    // Side effects already ran inside createLoan; scheduleDrain needs the event.
    try {
      const { scheduleDrain } = await import("$lib/server/jobs/after-response");
      scheduleDrain(event);
    } catch {
      /* best-effort */
    }

    if (!created.ok) {
      if (idempotencyKey) {
        try {
          await db
            .delete(idempotencyKeys)
            .where(eq(idempotencyKeys.key, idempotencyKey));
        } catch {
          /* best-effort */
        }
      }
      return json(
        {
          error: created.error,
          ...(created.fieldErrors ? { fieldErrors: created.fieldErrors } : {}),
        },
        { status: created.status },
      );
    }

    const responseBody = {
      ...created.loan,
      signingInvitations: created.signingInvitations,
    };
    if (idempotencyKey) {
      await rememberIdempotentResponse(
        idempotencyKey,
        userId,
        idempotencyRoute,
        201,
        responseBody,
      );
    }
    return json(responseBody, { status: 201 });
  } catch (error) {
    console.error("Error creating loan:", error);
    try {
      const key = event.request.headers.get("idempotency-key");
      if (key) {
        await db
          .delete(idempotencyKeys)
          .where(eq(idempotencyKeys.key, key.trim()));
      }
    } catch {
      /* cleanup is best-effort */
    }
    return json(publicJsonError("Failed to create loan", error), {
      status: 500,
    });
  }
};
