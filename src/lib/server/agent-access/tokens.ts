import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, count, desc, eq, gt, isNull, lt, or } from "drizzle-orm";
import { db } from "$lib/server/db";
import { agentTokens, users } from "$lib/server/db/schema";
import type {
  AgentScopes,
  AgentTokenCreate,
  AgentTokenSummary,
} from "$lib/agent-access";

const TOKEN_MARK = "kame_agt_";
const TOKEN_FORMAT = /^kame_agt_[A-Za-z0-9_-]{43}$/;
const PREFIX_LENGTH = TOKEN_MARK.length + 6;
const DAY_MS = 86_400_000;
const LAST_USED_STEP_MS = 60_000;

export const MAX_ACTIVE_AGENT_TOKENS = 10;

function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Returns the plain token once. Null when the user has too many active ones. */
export async function createAgentToken(
  userId: string,
  input: AgentTokenCreate,
): Promise<(AgentTokenSummary & { token: string }) | null> {
  const token = `${TOKEN_MARK}${randomBytes(32).toString("base64url")}`;
  const row = await db.transaction(async (tx) => {
    // One at a time per user, so requests sent together cannot pass the limit.
    await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for("update");
    const [active] = await tx
      .select({ value: count() })
      .from(agentTokens)
      .where(
        and(
          eq(agentTokens.userId, userId),
          isNull(agentTokens.revokedAt),
          gt(agentTokens.expiresAt, new Date()),
        ),
      );
    if (active.value >= MAX_ACTIVE_AGENT_TOKENS) return null;
    const [created] = await tx
      .insert(agentTokens)
      .values({
        userId,
        name: input.name,
        tokenHash: hashToken(token),
        tokenPrefix: token.slice(0, PREFIX_LENGTH),
        scopes: input.scopes,
        expiresAt: new Date(Date.now() + input.expiresInDays * DAY_MS),
      })
      .returning();
    return created;
  });
  if (!row) return null;
  const { id, name, tokenPrefix, scopes, expiresAt, lastUsedAt, createdAt } =
    row;
  return {
    id,
    name,
    tokenPrefix,
    scopes,
    expiresAt,
    lastUsedAt,
    createdAt,
    token,
  };
}

/** Tokens the user has not revoked, including expired ones. */
export async function listAgentTokens(
  userId: string,
): Promise<AgentTokenSummary[]> {
  return db
    .select({
      id: agentTokens.id,
      name: agentTokens.name,
      tokenPrefix: agentTokens.tokenPrefix,
      scopes: agentTokens.scopes,
      expiresAt: agentTokens.expiresAt,
      lastUsedAt: agentTokens.lastUsedAt,
      createdAt: agentTokens.createdAt,
    })
    .from(agentTokens)
    .where(and(eq(agentTokens.userId, userId), isNull(agentTokens.revokedAt)))
    .orderBy(desc(agentTokens.createdAt));
}

export async function revokeAgentToken(
  userId: string,
  tokenId: string,
): Promise<boolean> {
  const rows = await db
    .update(agentTokens)
    .set({ revokedAt: new Date() })
    .where(
      and(
        eq(agentTokens.id, tokenId),
        eq(agentTokens.userId, userId),
        isNull(agentTokens.revokedAt),
      ),
    )
    .returning();
  return rows.length > 0;
}

export interface AgentIdentity {
  tokenId: string;
  scopes: AgentScopes;
  user: Pick<
    typeof users.$inferSelect,
    "id" | "name" | "email" | "image" | "role"
  >;
  expiresAt: Date;
}

/** The token's user, or null for an unknown, expired or revoked token. */
export async function findAgentIdentity(
  token: string,
): Promise<AgentIdentity | null> {
  if (!TOKEN_FORMAT.test(token)) return null;
  const hash = hashToken(token);
  const now = new Date();
  const [row] = await db
    .select({
      tokenId: agentTokens.id,
      tokenHash: agentTokens.tokenHash,
      scopes: agentTokens.scopes,
      expiresAt: agentTokens.expiresAt,
      user: {
        id: users.id,
        name: users.name,
        email: users.email,
        image: users.image,
        role: users.role,
      },
    })
    .from(agentTokens)
    .innerJoin(users, eq(users.id, agentTokens.userId))
    .where(
      and(
        eq(agentTokens.tokenHash, hash),
        isNull(agentTokens.revokedAt),
        gt(agentTokens.expiresAt, now),
      ),
    )
    .limit(1);
  if (!row || !timingSafeEqual(Buffer.from(row.tokenHash), Buffer.from(hash))) {
    return null;
  }

  await db
    .update(agentTokens)
    .set({ lastUsedAt: now })
    .where(
      and(
        eq(agentTokens.id, row.tokenId),
        or(
          isNull(agentTokens.lastUsedAt),
          lt(
            agentTokens.lastUsedAt,
            new Date(now.getTime() - LAST_USED_STEP_MS),
          ),
        ),
      ),
    );
  const { tokenId, scopes, expiresAt, user } = row;
  return { tokenId, scopes, expiresAt, user };
}
