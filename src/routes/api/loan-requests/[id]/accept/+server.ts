import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { z } from "zod";
import { getSession } from "$lib/server/session";
import { parseIdParam } from "$lib/server/route-params";
import { acceptLoanRequest } from "$lib/server/loan-requests/approve";
import { publicJsonError } from "$lib/server/http-error";

const acceptBodySchema = z.object({
  version: z.coerce.number().int().positive(),
});

export const POST: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    const requestId = parseIdParam(event.params.id);
    if (requestId === null) {
      return json({ error: "Invalid loan request id" }, { status: 400 });
    }

    const parsed = acceptBodySchema.safeParse(await event.request.json());
    if (!parsed.success) {
      return json(
        { error: parsed.error.issues[0]?.message ?? "Invalid body" },
        { status: 400 },
      );
    }

    const result = await acceptLoanRequest({
      requestId,
      actorUserId: userId,
      version: parsed.data.version,
    });
    if (!result.ok) {
      return json({ error: result.error }, { status: result.status });
    }

    return json({ success: true });
  } catch (error) {
    console.error("Error accepting loan request:", error);
    return json(publicJsonError("Failed to accept loan request", error), {
      status: 500,
    });
  }
};
