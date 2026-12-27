import type { RequestHandler } from "./$types";
import { readContacts } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readContacts;
