/**
 * AI gateway entry point for feature code. One call = kill switch → daily cap →
 * cache → transport → strict JSON + zod validation (one repair retry) → metering.
 */
import type { z } from "zod";
import { buildCacheKey, getCachedResult, setCachedResult } from "./cache";
import {
  getAssistantLimits,
  getDailyCallLimit,
  getDisabledFeatures,
  getConfiguredProviders,
  isAiConfigured,
  isAssistantConfigured,
  isAiKillSwitchOn,
  isResponseCacheEnabled,
} from "./config";
import { AiGatewayError, isAiGatewayError } from "./errors";
import {
  estimateCostUsd,
  resolveFeatureRoute,
  type AiFeature,
  type AiProvider,
  type ChainStep,
} from "./features";
import type { PromptDefinition } from "./prompt";
import {
  callModel,
  type AiPart,
  type TransportResult,
  type TransportUsage,
} from "./transport";
import { countRecentCalls, getDailyCostUsd, recordAiUsage } from "./usage";

export interface GenerateStructuredOptions<Ctx, T> {
  feature: AiFeature;
  prompt: PromptDefinition<Ctx>;
  promptContext: Ctx;
  /** Input parts after the instruction text (images, extra text). */
  parts: AiPart[];
  schema: z.ZodType<T>;
  /** Gemini responseSchema (OpenAPI subset). */
  responseSchema: Record<string, unknown>;
  userId: string;
  /** Extra cache-key material (e.g. image bytes). Omit to skip the cache. */
  cacheInput?: Array<string | Buffer>;
}

export interface StructuredResult<T> {
  data: T;
  provider: AiProvider | null;
  model: string | null;
  cacheHit: boolean;
  fallbackUsed: boolean;
}

export interface ClientDeps {
  callModel: typeof callModel;
}

const defaultDeps: ClientDeps = { callModel };

/** Throws `disabled` / `not_configured` when the feature cannot run right now. */
export function assertFeatureEnabled(feature: AiFeature): void {
  // The assistant tool loop only speaks Gemini; Claude or OpenAI keys alone do not run it.
  const configured =
    feature === "assistant_chat" ? isAssistantConfigured() : isAiConfigured();
  if (!configured) {
    throw new AiGatewayError("not_configured", "No AI provider keys");
  }
  if (isAiKillSwitchOn() || getDisabledFeatures().has(feature)) {
    throw new AiGatewayError("disabled", `AI feature ${feature} is disabled`);
  }
}

const PAID_PROVIDERS: ReadonlySet<AiProvider> = new Set([
  "anthropic",
  "openai",
]);

/**
 * Call-count cap, plus the daily cost budget (`AI_DAILY_COST_USD_PER_USER`)
 * when a paid provider can answer this feature. The cost check is soft: it
 * reads spend already recorded, so scans in flight can pass it together.
 */
async function assertWithinDailyCap(
  userId: string,
  feature: AiFeature,
  chain: ChainStep[],
): Promise<void> {
  const limit = getDailyCallLimit();
  if (limit > 0 && (await countRecentCalls(userId)) >= limit) {
    throw new AiGatewayError("quota_exceeded", "Daily AI call limit reached");
  }

  const budgetUsd = getAssistantLimits().dailyCostUsd;
  if (budgetUsd === 0) return;
  const configured = new Set(getConfiguredProviders());
  const hasPaidStep = chain.some(
    (step) =>
      PAID_PROVIDERS.has(step.provider) && configured.has(step.provider),
  );
  if (hasPaidStep && (await getDailyCostUsd(userId, feature)) >= budgetUsd) {
    throw new AiGatewayError("quota_exceeded", "Daily AI cost limit reached");
  }
}

/** Strict parse: whole reply must be JSON (a ```json fence is tolerated). */
export function parseJsonReply(text: string): unknown {
  const trimmed = text.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(trimmed);
  return JSON.parse(fenced ? fenced[1] : trimmed);
}

function formatIssues(error: z.ZodError): string {
  return error.issues
    .slice(0, 10)
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
}

function addUsage(a: TransportUsage, b: TransportUsage): TransportUsage {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
  };
}

type Validation<T> = { ok: true; data: T } | { ok: false; issues: string };

function validate<T>(schema: z.ZodType<T>, text: string): Validation<T> {
  let raw: unknown;
  try {
    raw = parseJsonReply(text);
  } catch {
    return { ok: false, issues: "reply was not valid JSON" };
  }
  const parsed = schema.safeParse(raw);
  return parsed.success
    ? { ok: true, data: parsed.data }
    : { ok: false, issues: formatIssues(parsed.error) };
}

export async function generateStructured<Ctx, T>(
  options: GenerateStructuredOptions<Ctx, T>,
  deps: ClientDeps = defaultDeps,
): Promise<StructuredResult<T>> {
  const { feature, prompt, userId, schema } = options;
  const route = resolveFeatureRoute(feature);
  const base = {
    userId,
    feature,
    promptId: prompt.id,
    promptVersion: prompt.version,
  };

  assertFeatureEnabled(feature);

  const cacheKey =
    options.cacheInput && isResponseCacheEnabled()
      ? buildCacheKey([
          userId,
          `${prompt.id}@${prompt.version}`,
          ...route.chain.map((step) => step.model),
          ...options.cacheInput,
        ])
      : null;

  if (cacheKey) {
    const cached = await getCachedResult(userId, cacheKey);
    const parsed = cached === null ? null : schema.safeParse(cached);
    if (parsed?.success) {
      await recordAiUsage({
        ...base,
        provider: null,
        model: null,
        inputTokens: 0,
        outputTokens: 0,
        estCostUsd: 0,
        latencyMs: 0,
        status: "success",
        errorCode: null,
        fallbackUsed: false,
        cacheHit: true,
      });
      return {
        data: parsed.data,
        provider: null,
        model: null,
        cacheHit: true,
        fallbackUsed: false,
      };
    }
  }

  await assertWithinDailyCap(userId, feature, route.chain);

  const system = prompt.build(options.promptContext);
  const startedAt = Date.now();
  let usage: TransportUsage = { inputTokens: 0, outputTokens: 0 };
  let costUsd = 0;
  let last: TransportResult | null = null;
  const onWastedUsage = (provider: AiProvider, wasted: TransportUsage) => {
    usage = addUsage(usage, wasted);
    costUsd += estimateCostUsd(route, provider, wasted);
  };

  /** Providers whose reply was still invalid after the repair call. */
  const failed: AiProvider[] = [];
  let issues = "";
  const configured = new Set(getConfiguredProviders());
  const providersLeft = () =>
    route.chain.some(
      (step) =>
        configured.has(step.provider) && !failed.includes(step.provider),
    );
  /** One absolute deadline: every call, repairs included, gets only what is left. */
  const remainingMs = () => route.deadlineMs - (Date.now() - startedAt);

  try {
    let accepted: { data: T; answer: TransportResult } | null = null;

    // Each round fails at least one provider, so the chain bounds the loop.
    while (!accepted && providersLeft()) {
      if (last && remainingMs() <= 1_000) break;
      const request = {
        route,
        system,
        responseSchema: options.responseSchema,
        onWastedUsage,
      };

      const first = await deps.callModel({
        ...request,
        parts: options.parts,
        skipProviders: [...failed],
        deadlineMs: remainingMs(),
      });
      last = first;
      usage = addUsage(usage, first.usage);
      costUsd += estimateCostUsd(route, first.provider, first.usage);
      let result = validate(schema, first.text);
      let answer = first;

      if (!result.ok) {
        issues = result.issues;
        failed.push(first.provider);
        // The repair goes back to the provider that wrote the invalid reply.
        const repairSkips = route.chain
          .map((step) => step.provider)
          .filter((provider) => provider !== first.provider);
        if (remainingMs() > 1_000) {
          try {
            const repair = await deps.callModel({
              ...request,
              parts: [
                ...options.parts,
                {
                  type: "text",
                  text: `Your previous reply did not match the required JSON schema (${issues}). Reply again with only the corrected JSON object.`,
                },
              ],
              skipProviders: repairSkips,
              deadlineMs: remainingMs(),
            });
            last = repair;
            answer = repair;
            usage = addUsage(usage, repair.usage);
            costUsd += estimateCostUsd(route, repair.provider, repair.usage);
            result = validate(schema, repair.text);
            if (!result.ok) issues = result.issues;
          } catch (error) {
            // The provider failed on the repair; the next one still gets its turn.
            if (!isAiGatewayError(error)) throw error;
          }
        }
      }

      if (result.ok) accepted = { data: result.data, answer };
    }

    if (!accepted) {
      throw new AiGatewayError("invalid_output", issues, {
        provider: last?.provider ?? undefined,
      });
    }
    const { data, answer } = accepted;
    last = answer;

    await recordAiUsage({
      ...base,
      provider: last.provider,
      model: last.model,
      ...usage,
      estCostUsd: costUsd,
      latencyMs: Date.now() - startedAt,
      status: "success",
      errorCode: null,
      fallbackUsed: last.fallbackUsed,
      cacheHit: false,
    });

    if (cacheKey) {
      await setCachedResult(userId, cacheKey, feature, data);
    }

    return {
      data,
      provider: last.provider,
      model: last.model,
      cacheHit: false,
      fallbackUsed: last.fallbackUsed,
    };
  } catch (error) {
    const gatewayError = isAiGatewayError(error)
      ? error
      : new AiGatewayError("provider_error", (error as Error)?.message);
    const provider = last?.provider ?? gatewayError.provider;
    await recordAiUsage({
      ...base,
      provider,
      model: last?.model ?? null,
      ...usage,
      estCostUsd: costUsd,
      latencyMs: Date.now() - startedAt,
      status: "error",
      errorCode: gatewayError.code,
      fallbackUsed: last?.fallbackUsed ?? false,
      cacheHit: false,
    });
    throw gatewayError;
  }
}

/**
 * Agent-profile entry point (assistant). Kept as a thin seam so the stream
 * route never imports the loop directly and future non-interactive profiles
 * can call the same gateway checks.
 */
export async function runAgentTurn(
  input: import("./agent/turn").TurnInput,
): Promise<import("./agent/turn").TurnOutput> {
  assertFeatureEnabled("assistant_chat");
  const { runAssistantTurn } = await import("./agent/turn");
  return runAssistantTurn(input);
}
