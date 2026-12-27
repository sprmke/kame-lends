import type { RequestHandler } from "./$types";
import { readDebts } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readDebts;
