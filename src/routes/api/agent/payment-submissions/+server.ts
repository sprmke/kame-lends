import type { RequestHandler } from "./$types";
import { readPaymentSubmissions } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readPaymentSubmissions;
