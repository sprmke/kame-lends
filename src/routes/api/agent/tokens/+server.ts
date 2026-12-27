import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { agentTokenCreateSchema } from "$lib/agent-access";
import {
  createAgentToken,
  listAgentTokens,
  MAX_ACTIVE_AGENT_TOKENS,
} from "$lib/server/agent-access/tokens";

export const GET: RequestHandler = async ({ locals }) => {
  const userId = locals.session?.user?.id;
  if (!userId) return json({ error: "Unauthorized" }, { status: 401 });
  return json(await listAgentTokens(userId));
};

export const POST: RequestHandler = async ({ locals, request }) => {
  const userId = locals.session?.user?.id;
  if (!userId) return json({ error: "Unauthorized" }, { status: 401 });

  const body = agentTokenCreateSchema.safeParse(
    await request.json().catch(() => null),
  );
  if (!body.success) {
    return json({ error: body.error.issues[0].message }, { status: 400 });
  }
  const created = await createAgentToken(userId, body.data);
  if (!created) {
    return json(
      {
        error: `You can have ${MAX_ACTIVE_AGENT_TOKENS} active tokens. Revoke one first.`,
      },
      { status: 409 },
    );
  }
  return json(created, { status: 201 });
};
