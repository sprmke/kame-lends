import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { agentManifest } from "$lib/server/agent-access/registry";

export const GET: RequestHandler = async ({ locals }) => {
  const user = locals.session?.user;
  if (!user?.id || !locals.agent) {
    return json({ error: "Unauthorized" }, { status: 401 });
  }
  return json(
    agentManifest(
      { id: user.id, label: user.email ?? user.name ?? "Kame Lends" },
      locals.agent.scopes,
    ),
  );
};
