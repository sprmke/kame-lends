import { json, type RequestEvent } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import { idempotencyKeys } from "$lib/server/db/schema";
import {
  claimIdempotencyKey,
  findIdempotentResponse,
  idempotencyKeyOf,
  rememberIdempotentResponse,
} from "$lib/server/idempotency";

type IdempotentResult = { status: number; body: Record<string, unknown> };

export async function runIdempotentPost(
  event: RequestEvent,
  userId: string,
  route: string,
  run: () => Promise<IdempotentResult>,
): Promise<Response> {
  const request = event.request;
  const idempotencyKey = idempotencyKeyOf(request);
  if (idempotencyKey) {
    const replay = await findIdempotentResponse(idempotencyKey, userId, route);
    if (replay) {
      return json(replay.body as Record<string, unknown>, {
        status: replay.status,
      });
    }
  }

  if (idempotencyKey) {
    const claimed = await claimIdempotencyKey(idempotencyKey, userId, route);
    if (!claimed) {
      const replay = await findIdempotentResponse(
        idempotencyKey,
        userId,
        route,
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

  const result = await run();

  if (idempotencyKey) {
    if (result.status >= 400) {
      try {
        await db
          .delete(idempotencyKeys)
          .where(eq(idempotencyKeys.key, idempotencyKey));
      } catch {
        /* best-effort */
      }
    } else {
      await rememberIdempotentResponse(
        idempotencyKey,
        userId,
        route,
        result.status,
        result.body,
      );
    }
  }

  return json(result.body, { status: result.status });
}

export async function clearIdempotencyOnError(request: Request): Promise<void> {
  const key = request.headers.get("idempotency-key")?.trim();
  if (!key) return;
  try {
    await db.delete(idempotencyKeys).where(eq(idempotencyKeys.key, key));
  } catch {
    /* best-effort */
  }
}
