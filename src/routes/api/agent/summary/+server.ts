import type { RequestHandler } from "./$types";
import { readSummary } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readSummary;
