import type { RequestHandler } from "./$types";
import { readGroups } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readGroups;
