import type { Session as AuthSession } from "@auth/core/types";
import type { AgentScopes } from "$lib/agent-access";

declare global {
  namespace App {
    interface Locals {
      auth(): Promise<AuthSession | null>;
      /** Resolved once per request in hooks.server.ts. */
      session: AuthSession | null;
      /** Set only when an agent token made this API request. */
      agent?: { tokenId: string; scopes: AgentScopes };
    }
    interface Session {
      user?: {
        id: string;
        name?: string | null;
        email?: string | null;
        image?: string | null;
        role?: "admin" | "investor" | string;
      };
    }
  }
}

export {};
