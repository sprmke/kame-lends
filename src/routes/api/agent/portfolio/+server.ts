import type { RequestHandler } from "./$types";
import { readPortfolio } from "$lib/server/agent-access/reads";

export const GET: RequestHandler = readPortfolio;
