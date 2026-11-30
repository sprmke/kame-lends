import type { PageServerLoad } from "./$types";
import { requireWorkspaceAdminPage } from "$lib/server/workspace-admin";
import { getNavCapabilities } from "$lib/server/access-control";
import { listRequestTargetsForUser } from "$lib/server/loan-requests/access";
import { SHOW_LOAN_REQUESTS_UI } from "$lib/feature-flags";

export const load: PageServerLoad = async (event) => {
  const session = await requireWorkspaceAdminPage(event, "/loans");
  const userId = session.user.id;
  const caps = await getNavCapabilities(userId);
  const targets = SHOW_LOAN_REQUESTS_UI
    ? await listRequestTargetsForUser(userId)
    : [];

  const preferRequestForm =
    SHOW_LOAN_REQUESTS_UI && targets.length > 0 && !caps.isAdminWorkspace;

  return {
    preferRequestForm,
    hasRequestTargets: targets.length > 0,
    isAdminWorkspace: caps.isAdminWorkspace,
  };
};
