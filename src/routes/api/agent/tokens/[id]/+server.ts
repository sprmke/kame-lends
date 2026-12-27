import { json } from "@sveltejs/kit";
import { z } from "zod";
import type { RequestHandler } from "./$types";
import { revokeAgentToken } from "$lib/server/agent-access/tokens";
import { notFound } from "$lib/server/route-auth";

export const DELETE: RequestHandler = async ({ locals, params }) => {
  const userId = locals.session?.user?.id;
  if (!userId) return json({ error: "Unauthorized" }, { status: 401 });
  const id = z.uuid().safeParse(params.id);
  if (!id.success || !(await revokeAgentToken(userId, id.data))) {
    return notFound("Token not found");
  }
  return json({ ok: true });
};
