/**
 * Per-feature model routing. Add a feature here first, then a prompt in `prompts/`,
 * then call `generateStructured` (or `runAgentTurn` for agent profiles).
 * Prices are USD per 1M tokens and only feed the cost estimate in `ai_usage_events`.
 *
 * Model lifecycle checked 2026-11-21:
 * - `gemini-2.5-flash` is deprecated and routes to `gemini-3.5-flash-lite`
 *   starting 2026-12-01, so receipt extraction moves to the replacement now.
 * - `gemini-3.8-flash` is the current stable Flash model with no shutdown date.
 */
export const AI_FEATURES = ["receipt_extraction", "assistant_chat"] as const;

export type AiFeature = (typeof AI_FEATURES)[number];

export type AiProvider = "anthropic" | "openai" | "gemini" | "groq";

export interface ChainStep {
  provider: AiProvider;
  model: string;
  price: { inputPerM: number; outputPerM: number };
}

export interface AiFeatureRoute {
  /**
   * Providers in the order they are tried. A step whose key is missing, whose
   * breaker is open, or that cannot read the input is skipped.
   */
  chain: ChainStep[];
  maxOutputTokens: number;
  /** Gemini 2.5 fallback only. Gemini 3 models use `thinkingLevel`. */
  thinkingBudget: number;
  /** Gemini 3 reasoning depth. */
  thinkingLevel: "minimal" | "low" | "medium" | "high";
  temperature: number;
  /** Per HTTP attempt. */
  timeoutMs: number;
  /** Whole call across every provider, so failover never stacks timeouts. */
  deadlineMs: number;
}

/*
 * Prices checked 2026-12-20 on the providers' pricing pages:
 * - Claude Sonnet 5.5: $2 in / $10 out per 1M tokens (platform.claude.com pricing).
 * - OpenAI gpt-5.5: $5 in / $30 out (developers.openai.com model page).
 * - OpenAI gpt-5.4-mini: $0.75 in / $4.50 out (developers.openai.com model page, 2026-12-27).
 */
export const AI_FEATURE_ROUTES: Record<AiFeature, AiFeatureRoute> = {
  receipt_extraction: {
    chain: [
      {
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        price: { inputPerM: 2, outputPerM: 10 },
      },
      {
        provider: "openai",
        model: "gpt-5.5",
        price: { inputPerM: 5, outputPerM: 30 },
      },
      {
        provider: "gemini",
        model: "gemini-3.5-flash-lite",
        price: { inputPerM: 0.3, outputPerM: 2.5 },
      },
      {
        provider: "groq",
        model: "meta-llama/llama-4-scout-17b-16e-instruct",
        price: { inputPerM: 0.11, outputPerM: 0.34 },
      },
    ],
    maxOutputTokens: 2048,
    thinkingBudget: 0,
    thinkingLevel: "minimal",
    temperature: 0.1,
    timeoutMs: 30_000,
    deadlineMs: 55_000,
  },
  assistant_chat: {
    // Gemini first until Claude and OpenAI pass the assistant evals (see
    // `docs/architecture/ai-assistant.md`); they answer only when Gemini fails.
    // `AI_ASSISTANT_PROVIDER_ORDER` reorders or trims this without a deploy of code.
    chain: [
      {
        provider: "gemini",
        model: "gemini-3.8-flash",
        // Promotional pricing through 2026-12-31; the table is an estimate only.
        price: { inputPerM: 0.75, outputPerM: 3.75 },
      },
      {
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        price: { inputPerM: 2, outputPerM: 10 },
      },
      {
        provider: "openai",
        model: "gpt-5.4-mini",
        price: { inputPerM: 0.75, outputPerM: 4.5 },
      },
    ],
    maxOutputTokens: 4096,
    thinkingBudget: 512,
    thinkingLevel: "medium",
    temperature: 0.2,
    timeoutMs: 25_000,
    deadlineMs: 55_000,
  },
};

const ENV_MODEL_OVERRIDE: Partial<Record<AiFeature, string>> = {
  receipt_extraction: "RECEIPT_EXTRACTION",
  assistant_chat: "ASSISTANT_CHAT",
};

/** Env var that reorders or trims a feature's provider chain. */
const ENV_PROVIDER_ORDER: Partial<Record<AiFeature, string>> = {
  assistant_chat: "AI_ASSISTANT_PROVIDER_ORDER",
};

/**
 * Applies a comma list such as `gemini,anthropic` to a chain: listed providers
 * in that order, unlisted ones dropped, unknown names ignored. A list that
 * names no provider of the chain leaves the default order alone.
 */
export function orderChain(
  chain: ChainStep[],
  list: string | undefined,
): ChainStep[] {
  const wanted = (list ?? "")
    .split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name, index, all) => name && all.indexOf(name) === index);
  const ordered = wanted.flatMap((name) =>
    chain.filter((step) => step.provider === name),
  );
  return ordered.length > 0 ? ordered : chain;
}

/**
 * Route for one feature, with the optional `<PROVIDER>_MODEL_OVERRIDE_<FEATURE>`
 * env model overrides applied (for example `GEMINI_MODEL_OVERRIDE_ASSISTANT_CHAT`).
 * Feature code must use this instead of reading `AI_FEATURE_ROUTES` directly so
 * a retired model can be swapped without a deploy.
 */
export function resolveFeatureRoute(feature: AiFeature): AiFeatureRoute {
  const route = AI_FEATURE_ROUTES[feature];
  const suffix = ENV_MODEL_OVERRIDE[feature];
  if (!suffix) return route;
  const orderVar = ENV_PROVIDER_ORDER[feature];
  return {
    ...route,
    chain: orderChain(
      route.chain,
      orderVar ? process.env[orderVar] : undefined,
    ).map((step) => {
      const override =
        process.env[
          `${step.provider.toUpperCase()}_MODEL_OVERRIDE_${suffix}`
        ]?.trim();
      return override ? { ...step, model: override } : step;
    }),
  };
}

/** Claude and OpenAI think before answering, and thinking tokens count against the output limit. */
export function reasoningTokenBudget(
  route: AiFeatureRoute,
  maxOutputTokens: number = route.maxOutputTokens,
): number {
  return maxOutputTokens * 2;
}

/** Model of a provider's step in the chain, or `""` when the route skips it. */
export function modelFor(route: AiFeatureRoute, provider: AiProvider): string {
  return route.chain.find((step) => step.provider === provider)?.model ?? "";
}

export function isAiFeature(value: unknown): value is AiFeature {
  return (
    typeof value === "string" &&
    (AI_FEATURES as readonly string[]).includes(value)
  );
}

export function estimateCostUsd(
  route: AiFeatureRoute,
  provider: AiProvider,
  usage: { inputTokens: number; outputTokens: number },
): number {
  const price = route.chain.find((step) => step.provider === provider)?.price;
  if (!price) return 0;
  const cost =
    (usage.inputTokens * price.inputPerM +
      usage.outputTokens * price.outputPerM) /
    1_000_000;
  return Math.round(cost * 1_000_000) / 1_000_000;
}
