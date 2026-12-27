import { json, type RequestEvent } from "@sveltejs/kit";
import { eq } from "drizzle-orm";
import { db } from "$lib/server/db";
import { agentWriteEvents } from "$lib/server/db/schema";
import { consumeRateLimit } from "$lib/server/rate-limit-store";
import { findAgentIdentity } from "./tokens";
import { findAgentOperation, type AgentOperation } from "./registry";

type AgentAccess = NonNullable<App.Locals["agent"]>;

const REQUESTS_PER_MINUTE = 120;
const AGENT_BEARER = /^bearer\s+(kame_agt_.*)$/i;

function agentTokenOf(event: RequestEvent): string | null {
  const isApi =
    event.url.pathname.startsWith("/api/") ||
    event.route.id?.startsWith("/api/");
  if (!isApi) return null;
  const header = event.request.headers.get("authorization")?.trim() ?? "";
  return AGENT_BEARER.exec(header)?.[1] ?? null;
}

/**
 * Signs an agent request in as its token's user. The cookie is never read on
 * these requests, so a bad token cannot fall back to a signed-in browser.
 */
export async function signInAgent(
  event: RequestEvent,
): Promise<"not-agent" | "ok" | "refused"> {
  const token = agentTokenOf(event);
  if (token === null) return "not-agent";
  const identity = await findAgentIdentity(token);
  if (!identity) return "refused";
  const session = {
    user: { ...identity.user, role: identity.user.role ?? undefined },
    expires: identity.expiresAt.toISOString(),
  };
  event.locals.session = session;
  event.locals.auth = async () => session;
  event.locals.agent = { tokenId: identity.tokenId, scopes: identity.scopes };
  return "ok";
}

function tooManyRequests(retryAfterSec: number): Response {
  return json(
    { error: "Too many requests" },
    { status: 429, headers: { "Retry-After": String(retryAfterSec) } },
  );
}

function forbidden(message: string): Response {
  return json({ error: message }, { status: 403 });
}

const READ_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

async function checkAndRun(
  event: RequestEvent,
  operation: AgentOperation,
  agent: AgentAccess,
  run: () => Promise<Response>,
): Promise<Response> {
  const userId = event.locals.session?.user?.id;
  if (!userId) return json({ error: "Unauthorized" }, { status: 401 });
  if (operation.access === "write" && agent.scopes !== "read write") {
    return forbidden("This token can only read");
  }
  for (const guard of operation.guards ?? []) {
    const refusal = await guard(event, userId);
    if (refusal) return refusal;
  }
  return run();
}

/** Runs a listed operation, and refuses every other route. */
export async function runAgentOperation(
  event: RequestEvent,
  agent: AgentAccess,
  run: () => Promise<Response>,
): Promise<Response> {
  const limit = await consumeRateLimit(
    `agent:${agent.tokenId}`,
    REQUESTS_PER_MINUTE,
  );
  if (!limit.allowed) return tooManyRequests(limit.retryAfterSec);

  const operation = findAgentOperation(event.request.method, event.route.id);
  if (!operation) {
    if (!READ_METHODS.has(event.request.method)) {
      await db.insert(agentWriteEvents).values({
        tokenId: agent.tokenId,
        operation: "unlisted",
        path: event.url.pathname,
        status: 403,
      });
    }
    return forbidden("Not available to agent tokens");
  }
  if (operation.perMinute) {
    const own = await consumeRateLimit(
      `agent:${agent.tokenId}:${operation.id}`,
      operation.perMinute,
    );
    if (!own.allowed) return tooManyRequests(own.retryAfterSec);
  }
  if (operation.access === "read") {
    return checkAndRun(event, operation, agent, run);
  }

  const [audit] = await db
    .insert(agentWriteEvents)
    .values({
      tokenId: agent.tokenId,
      operation: operation.id,
      path: event.url.pathname,
    })
    .returning();
  let status = 500;
  try {
    const response = await checkAndRun(event, operation, agent, run);
    status = response.status;
    return response;
  } finally {
    // The write already happened, so a failed update must not report an error.
    await db
      .update(agentWriteEvents)
      .set({ status })
      .where(eq(agentWriteEvents.id, audit.id))
      .catch((error: unknown) => {
        console.error("[agent-access] audit status not saved", error);
      });
  }
}
