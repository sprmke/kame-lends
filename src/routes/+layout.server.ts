import type { LayoutServerLoad } from "./$types";
import { getNavCapabilities } from "$lib/server/access-control";
import {
  SHOW_BORROWER_PAYMENTS_UI,
  SHOW_GROUPS_UI,
  SHOW_LOAN_REQUESTS_UI,
} from "$lib/feature-flags";
import { getGroupsIndexForUser } from "$lib/server/cached-data";
import { countPendingReviewItems } from "$lib/server/loan-requests/access";

export const load: LayoutServerLoad = async ({ locals }) => {
  const session = locals.session;
  const navCapabilities = session?.user?.id
    ? await getNavCapabilities(session.user.id)
    : {
        isAdminWorkspace: false,
        hasInvestments: false,
        hasBorrowed: false,
        hasWitnessed: false,
        hasGroups: false,
        hasReviewInbox: false,
      };

  const reviewFlagsOn = SHOW_LOAN_REQUESTS_UI || SHOW_BORROWER_PAYMENTS_UI;
  let reviewBadgeCount = 0;
  if (session?.user?.id && reviewFlagsOn) {
    try {
      const counts = await countPendingReviewItems(session.user.id);
      reviewBadgeCount = counts.total;
    } catch (error) {
      console.error("[layout] review badge count failed", error);
      reviewBadgeCount = 0;
    }
  }

  // Single rollout gate: hide nav + chips until SHOW_GROUPS_UI is flipped.
  // Any signed-in user can open Groups (owned + shared); membership no longer gates the nav item.
  const gatedCaps = {
    ...navCapabilities,
    hasGroups: SHOW_GROUPS_UI && Boolean(session?.user?.id),
    hasReviewInbox: reviewFlagsOn && Boolean(session?.user?.id),
  };

  const groupsIndex =
    SHOW_GROUPS_UI && session?.user?.id
      ? await getGroupsIndexForUser(session.user.id)
      : [];

  return {
    session,
    navCapabilities: gatedCaps,
    groupsIndex,
    reviewBadgeCount,
  };
};
