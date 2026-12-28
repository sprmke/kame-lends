import type { RequestHandler } from "./$types";
import { readLoans } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readLoans;
