import { json } from "@sveltejs/kit";
import type { RequestHandler } from "./$types";
import { getSession } from "$lib/server/session";
import { listRequestTargetsForUser } from "$lib/server/loan-requests/access";

export const GET: RequestHandler = async (event) => {
  try {
    const session = await getSession(event);
    const userId = session?.user?.id;
    if (!userId) {
      return json({ error: "Unauthorized" }, { status: 401 });
    }

    return json(await listRequestTargetsForUser(userId));
  } catch (error) {
    console.error("Error listing loan request targets:", error);
    return json({ error: "Failed to list targets" }, { status: 500 });
  }
};
