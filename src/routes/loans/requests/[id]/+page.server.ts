import { error, redirect } from "@sveltejs/kit";
import type { PageServerLoad } from "./$types";
import { eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import { loanRequests } from "$lib/server/db/schema";
import {
  hasLoanRequestDecideAccess,
  hasLoanRequestViewAccess,
} from "$lib/server/loan-requests/access";
import { SHOW_LOAN_REQUESTS_UI } from "$lib/feature-flags";

export const load: PageServerLoad = async ({ locals, params }) => {
  if (!SHOW_LOAN_REQUESTS_UI) {
    throw redirect(303, "/loans");
  }
  const session = locals.session;
  if (!session?.user?.id) {
    throw redirect(303, "/signin");
  }

  const requestId = Number(params.id);
  if (!Number.isInteger(requestId) || requestId <= 0) {
    throw error(404, "Not found");
  }

  if (!(await hasLoanRequestViewAccess(requestId, session.user.id))) {
    throw error(404, "Not found");
  }

  const row = await db.query.loanRequests.findFirst({
    where: eq(loanRequests.id, requestId),
  });
  if (!row) {
    throw error(404, "Not found");
  }

  const canDecide = await hasLoanRequestDecideAccess(
    requestId,
    session.user.id,
  );
  const isRequester = row.requesterUserId === session.user.id;

  return {
    request: row,
    canDecide,
    isRequester,
  };
};
