import { z } from "zod";

export const AGENT_SCOPES = ["read", "read write"] as const;
export type AgentScopes = (typeof AGENT_SCOPES)[number];

export const AGENT_TOKEN_DEFAULT_DAYS = 180;
export const AGENT_TOKEN_MAX_DAYS = 365;

export const agentTokenCreateSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Name is too long"),
  scopes: z.enum(AGENT_SCOPES).default("read"),
  expiresInDays: z
    .number()
    .int()
    .min(1)
    .max(AGENT_TOKEN_MAX_DAYS)
    .default(AGENT_TOKEN_DEFAULT_DAYS),
});

export type AgentTokenCreate = z.infer<typeof agentTokenCreateSchema>;

export interface AgentTokenSummary {
  id: string;
  name: string;
  tokenPrefix: string;
  scopes: AgentScopes;
  expiresAt: Date | string;
  lastUsedAt: Date | string | null;
  createdAt: Date | string;
}
