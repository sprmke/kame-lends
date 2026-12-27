import type { RequestHandler } from "./$types";
import { readDebt } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readDebt;
