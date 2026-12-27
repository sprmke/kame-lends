import { eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import { rateLimitBuckets } from "$lib/server/db/schema";
import {
  nextRateLimitState,
  RATE_LIMIT_MAX,
  RATE_LIMIT_WINDOW_MS,
  type RateLimitDecision,
} from "$lib/server/rate-limit";

function failOpenOnStoreError(): boolean {
  return process.env.VERCEL_ENV !== "production";
}

/** Durable limiter (Postgres). Production fails closed if the store errors. */
export async function consumeRateLimit(
  key: string,
  limit: number = RATE_LIMIT_MAX,
  windowMs: number = RATE_LIMIT_WINDOW_MS,
): Promise<RateLimitDecision> {
  const now = Date.now();
  try {
    return await db.transaction(async (tx) => {
      // The no-op update locks the row, so requests at the same moment count one by one.
      const [current] = await tx
        .insert(rateLimitBuckets)
        .values({ key, count: 0, windowStart: new Date(now) })
        .onConflictDoUpdate({ target: rateLimitBuckets.key, set: { key } })
        .returning();
      const next = nextRateLimitState(
        { count: current.count, windowStart: current.windowStart.getTime() },
        now,
        limit,
        windowMs,
      );
      await tx
        .update(rateLimitBuckets)
        .set({ count: next.count, windowStart: new Date(next.windowStart) })
        .where(eq(rateLimitBuckets.key, key));
      return next;
    });
  } catch (error) {
    console.error("[rate-limit] store unavailable", error);
    if (failOpenOnStoreError()) {
      return {
        allowed: true,
        retryAfterSec: 0,
        count: 0,
        windowStart: now,
      };
    }
    return {
      allowed: false,
      retryAfterSec: 60,
      count: limit,
      windowStart: now,
    };
  }
}
