import type { RequestHandler } from "./$types";
import { readDues } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readDues;
