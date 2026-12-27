import type { RequestHandler } from "./$types";
import { readLoanRequests } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readLoanRequests;
