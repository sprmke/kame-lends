import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { and, eq } from "drizzle-orm";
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
import {
  canSubmitPaymentOnLoan,
  canViewPaymentSubmissionsOnLoan,
} from "$lib/server/payment-submissions/access";
import {
  createPaymentSubmission,
  listPaymentSubmissionsForLoan,
} from "$lib/server/payment-submissions/mutations";
import { hasLoanAdminAccess } from "$lib/server/access-control";
import { investors, loanInvestors } from "$lib/server/db/schema";

async function isInvestorOnLoan(
  loanId: number,
  userId: string,
): Promise<boolean> {
  const rows = await db
    .select({ id: loanInvestors.id })
    .from(loanInvestors)
    .innerJoin(investors, eq(investors.id, loanInvestors.investorId))
    .where(
      and(
        eq(loanInvestors.loanId, loanId),
        eq(investors.investorUserId, userId),
      ),
    )
    .limit(1);
  return rows.length > 0;
}

export const GET: RequestHandler = async (event) => {
  const session = await getSession(event);
  if (!session?.user?.id) {
    return json({ error: "Unauthorized" }, { status: 401 });
  }

  const loanId = parseIdParam(event.params.id);
  if (loanId === null) {
    return json({ error: "Invalid loan ID." }, { status: 400 });
  }

  if (!(await canViewPaymentSubmissionsOnLoan(loanId, session.user.id))) {
    return json({ error: "Not found" }, { status: 404 });
  }

  const isOwner = await hasLoanAdminAccess(loanId, session.user.id);
  const isInvestor = await isInvestorOnLoan(loanId, session.user.id);
  const borrowerOnly = !isOwner && !isInvestor;

  const submissions = await listPaymentSubmissionsForLoan(
    loanId,
    session.user.id,
    borrowerOnly,
  );
  return json({ submissions });
};

export const POST: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    if (!session?.user?.id) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    const loanId = parseIdParam(event.params.id);
    if (loanId === null) {
      return json({ error: "Invalid loan ID." }, { status: 400 });
    }

    const idempotencyKey = idempotencyKeyOf(event.request);
    const idempotencyRoute = `POST /api/loans/${loanId}/payment-submissions`;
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

    if (!(await canSubmitPaymentOnLoan(loanId, session.user.id))) {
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
    const result = await createPaymentSubmission({
      loanId,
      submitterUserId: session.user.id,
      body,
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
        { submission: result.submission },
      );
    }

    return json({ submission: result.submission }, { status: 201 });
  } catch (error) {
    console.error("Create payment submission failed:", error);
    return json({ error: "Failed to submit payment." }, { status: 500 });
  }
};
