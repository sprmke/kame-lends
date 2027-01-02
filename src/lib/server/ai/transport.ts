/**
 * The only module that names AI provider hosts (enforced by
 * `scripts/check-ai-gateway.mjs`). Owns key rotation, per-attempt timeouts,
 * jittered retries, the provider chain with failover, and the credit breaker.
 * Request and reply shapes for Claude and OpenAI live in `transport-anthropic.ts`
 * and `transport-openai.ts`. Feature code calls `generateStructured` in
 * `client.ts`, never this file directly.
 */
import { AttemptError, toNumber, type FailureKind } from "./attempt-error";
import {
  getAnthropicApiKey,
  getGeminiApiKeys,
  getGeminiPaidApiKey,
  getGroqApiKey,
  getOpenAiApiKey,
} from "./config";
import { AiGatewayError, type AiErrorCode } from "./errors";
import {
  modelFor,
  type AiFeatureRoute,
  type AiProvider,
  type ChainStep,
} from "./features";
import {
  geminiToolCall,
  geminiToolStream,
  parseGeminiToolReply,
} from "./tool-gemini";
import {
  anthropicToolCall,
  anthropicToolStream,
  parseAnthropicToolReply,
} from "./tool-anthropic";
import type {
  StreamDelta,
  ToolRequest,
  ToolStreamReader,
  ToolTurn,
} from "./tool-messages";
import {
  openAiToolCall,
  openAiToolStream,
  parseOpenAiToolReply,
} from "./tool-openai";
import { anthropicCall, parseAnthropicReply } from "./transport-anthropic";
import { chatContent, openAiCall, parseChatReply } from "./transport-openai";

const ANTHROPIC_MESSAGES_URL = "https://api.anthropic.com/v1/messages";
const OPENAI_CHAT_URL = "https://api.openai.com/v1/chat/completions";
const GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta";
const GROQ_CHAT_URL = "https://api.groq.com/openai/v1/chat/completions";
/** Images Claude, OpenAI and Groq read. Gemini also takes HEIC and PDF. */
const CHAT_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
]);

const ATTEMPTS_PER_KEY: Record<AiProvider, number> = {
  anthropic: 1,
  openai: 1,
  gemini: 2,
  groq: 2,
};
const BASE_BACKOFF_MS = 400;
const MAX_BACKOFF_MS = 4_000;
/**
 * Claude and OpenAI request shapes are model-specific, so a 4xx from them (bad
 * request, retired model) moves on to the next provider. Gemini and Groq stop
 * the chain on a 4xx, except a 404.
 */
export const PAID_PROVIDERS = new Set<AiProvider>(["anthropic", "openai"]);
/**
 * Time each later provider keeps when an earlier one is slow: the 5 s slot it
 * needs to answer plus 1 s margin (an attempt is refused under 1 s left).
 */
export const LATER_PROVIDER_RESERVE_MS = 6_000;
/** How long a provider that ran out of credits is skipped (per server instance). */
export const CREDIT_BREAKER_WINDOW_MS = 10 * 60_000;

export type AiPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string };

export interface TransportRequest {
  route: AiFeatureRoute;
  system: string;
  parts: AiPart[];
  /** Gemini `responseSchema` (OpenAPI subset). Groq gets JSON mode only. */
  responseSchema?: Record<string, unknown>;
  deadlineMs?: number;
  /**
   * Providers whose reply already failed validation (and its repair). They are
   * left out; once none are left the call throws `invalid_output`.
   */
  skipProviders?: readonly AiProvider[];
  /**
   * Called for every attempt that was billed but returned an unusable (empty)
   * reply, so the caller can meter tokens that never became a result.
   */
  onWastedUsage?: (provider: AiProvider, usage: TransportUsage) => void;
}

export interface TransportUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface TransportResult {
  text: string;
  provider: AiProvider;
  model: string;
  usage: TransportUsage;
  latencyMs: number;
  fallbackUsed: boolean;
}

export interface TransportDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => number;
  random: () => number;
}

const defaultDeps: TransportDeps = {
  fetch: (...args) => fetch(...args),
  sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now: () => Date.now(),
  random: () => Math.random(),
};

/** Jittered exponential backoff; a provider `retry-after` (seconds) wins when present. */
export function backoffDelayMs(
  attempt: number,
  retryAfter: string | null,
  random: () => number = Math.random,
): number {
  const retryAfterSec = retryAfter ? Number(retryAfter) : Number.NaN;
  if (Number.isFinite(retryAfterSec) && retryAfterSec >= 0) {
    return Math.min(retryAfterSec * 1000, MAX_BACKOFF_MS);
  }
  const exp = BASE_BACKOFF_MS * 2 ** attempt;
  return Math.min(exp + Math.floor(random() * BASE_BACKOFF_MS), MAX_BACKOFF_MS);
}

interface ProviderErrorBody {
  message: string;
  type: string;
  code: string;
}

function readErrorBody(body: unknown): ProviderErrorBody {
  const error = (
    body as {
      error?: { message?: unknown; type?: unknown; code?: unknown };
    } | null
  )?.error;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  return {
    message: text(error?.message),
    type: text(error?.type),
    code: text(error?.code),
  };
}

/** Anthropic reports spent credits as a 400 (or 402); OpenAI as `insufficient_quota`. */
function isCreditsExhausted(
  provider: AiProvider,
  status: number,
  error: ProviderErrorBody,
): boolean {
  if (provider === "anthropic") {
    return (
      status === 402 ||
      error.type === "billing_error" ||
      (status === 400 && /credit balance is too low/i.test(error.message))
    );
  }
  if (provider === "openai") {
    return (
      error.code === "insufficient_quota" || error.type === "insufficient_quota"
    );
  }
  return false;
}

function classifyStatus(
  provider: AiProvider,
  status: number,
  body: unknown,
): FailureKind {
  const error = readErrorBody(body);
  if (isCreditsExhausted(provider, status, error)) return "credits";
  if (status === 429) return "rate_limited";
  if (status === 401 || status === 403) return "auth";
  // Gemini reports a bad or expired key as 400 API_KEY_INVALID — rotate keys.
  if (status === 400 && /api[_ ]?key/i.test(error.message)) return "auth";
  if (status >= 400 && status < 500) return "bad_request";
  return "server";
}

const keyCursor: Record<AiProvider, number> = {
  anthropic: 0,
  openai: 0,
  gemini: 0,
  groq: 0,
};
const breakerOpenUntil = new Map<AiProvider, number>();

/** Test-only: key rotation and the credit breaker. */
export function resetKeyRotationForTests(): void {
  for (const provider of Object.keys(keyCursor) as AiProvider[]) {
    keyCursor[provider] = 0;
  }
  breakerOpenUntil.clear();
}

/** Round-robin start key per isolate so free-tier load spreads across projects. */
function nextKeyStartIndex(provider: AiProvider, keyCount: number): number {
  const start = keyCursor[provider] % keyCount;
  keyCursor[provider] = (keyCursor[provider] + 1) % keyCount;
  return start;
}

/** Keys in try order: the free keys rotated, then the paid Gemini key last. */
function keyOrder(provider: AiProvider, keys: string[]): string[] {
  const paid = provider === "gemini" ? getGeminiPaidApiKey() : null;
  const rotating = paid && keys.at(-1) === paid ? keys.slice(0, -1) : keys;
  if (rotating.length === 0) return keys;
  const start = nextKeyStartIndex(provider, rotating.length);
  return [
    ...rotating.slice(start),
    ...rotating.slice(0, start),
    ...keys.slice(rotating.length),
  ];
}

/** When the paid key is waiting, the free keys share a deadline that leaves it time. */
function keyDeadlines(
  provider: AiProvider,
  keyCount: number,
  deadline: number,
  now: number,
): number[] {
  const reserve = provider === "gemini" && keyCount > 1;
  const free =
    reserve && getGeminiPaidApiKey()
      ? Math.max(deadline - LATER_PROVIDER_RESERVE_MS, now)
      : deadline;
  return Array.from({ length: keyCount }, (_, k) =>
    k < keyCount - 1 ? free : deadline,
  );
}

export interface HttpCall {
  url: string;
  headers: Record<string, string>;
  body: string;
}

async function attemptJson(
  provider: AiProvider,
  call: HttpCall,
  timeoutMs: number,
  deps: TransportDeps,
  outerSignal?: AbortSignal,
): Promise<unknown> {
  const timeout = AbortSignal.timeout(timeoutMs);
  const signal = outerSignal
    ? AbortSignal.any([outerSignal, timeout])
    : timeout;
  let response: Response;
  try {
    response = await deps.fetch(call.url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...call.headers },
      body: call.body,
      signal,
    });
  } catch {
    throw new AttemptError(signal.aborted ? "timeout" : "network");
  }

  const body = await response.json().catch(() => null);
  // A body cut off by the deadline reads as empty; it must not pass for a 400.
  if (body === null && signal.aborted) throw new AttemptError("timeout");
  if (!response.ok) {
    throw new AttemptError(
      classifyStatus(provider, response.status, body),
      response.status,
      response.headers?.get?.("retry-after") ?? null,
    );
  }
  return body;
}

/**
 * Runs one provider across its keys with retry/backoff. Throws the last
 * `AttemptError`; a non-auth 400 stops trying this provider's other keys.
 */
async function withRetries<T>(
  provider: AiProvider,
  keys: string[],
  build: (key: string) => HttpCall,
  parse: (body: unknown) => T,
  options: {
    timeoutMs: number;
    deadline: number;
    signal?: AbortSignal;
    onWastedUsage?: (usage: TransportUsage) => void;
  },
  deps: TransportDeps,
): Promise<T> {
  const ordered = keyOrder(provider, keys);
  const deadlines = keyDeadlines(
    provider,
    keys.length,
    options.deadline,
    deps.now(),
  );
  const attempts = ATTEMPTS_PER_KEY[provider];
  let lastError: AttemptError = new AttemptError("server");

  for (let k = 0; k < keys.length; k += 1) {
    const key = ordered[k];
    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const remaining = deadlines[k] - deps.now();
      if (remaining <= 1_000) {
        if (deadlines[k] === options.deadline) {
          throw new AttemptError("timeout");
        }
        break;
      }
      if (options.signal?.aborted) throw new AttemptError("network");
      try {
        const body = await attemptJson(
          provider,
          build(key),
          Math.min(options.timeoutMs, remaining),
          deps,
          options.signal,
        );
        return parse(body);
      } catch (error) {
        lastError =
          error instanceof AttemptError ? error : new AttemptError("server");
        if (lastError.usage) options.onWastedUsage?.(lastError.usage);
        if (lastError.kind === "bad_request") throw lastError;
        if (!lastError.retryable) break;
        if (lastError.kind === "rate_limited" && k < keys.length - 1) break;
        if (attempt < attempts - 1) {
          const wait = backoffDelayMs(
            attempt,
            lastError.retryAfter,
            deps.random,
          );
          if (
            deadlines[k] < options.deadline &&
            deps.now() + wait >= deadlines[k]
          ) {
            break;
          }
          await deps.sleep(wait);
        }
      }
    }
  }
  throw lastError;
}

interface ParsedReply {
  text: string;
  usage: TransportUsage;
}

function parseGeminiReply(body: unknown): ParsedReply {
  const typed = body as {
    candidates?: Array<{
      content?: { parts?: Array<{ text?: unknown; thought?: unknown }> };
    }>;
    usageMetadata?: Record<string, unknown>;
  } | null;
  const parts = typed?.candidates?.[0]?.content?.parts ?? [];
  const text = parts
    .filter((part) => part.thought !== true && typeof part.text === "string")
    .map((part) => part.text as string)
    .join("")
    .trim();
  const meta = typed?.usageMetadata ?? {};
  const usage = {
    inputTokens: toNumber(meta.promptTokenCount),
    outputTokens:
      toNumber(meta.candidatesTokenCount) + toNumber(meta.thoughtsTokenCount),
  };
  if (!text) throw new AttemptError("empty", null, null, usage);
  return { text, usage };
}

/** Gemini 2.5 uses a token budget; Gemini 3 uses a reasoning level. */
export function thinkingConfigFor(
  route: AiFeatureRoute,
  model: string = modelFor(route, "gemini"),
): Record<string, unknown> {
  return /^gemini-2\.5/.test(model)
    ? { thinkingBudget: route.thinkingBudget }
    : { thinkingLevel: route.thinkingLevel };
}

function geminiCall(
  key: string,
  model: string,
  request: TransportRequest,
): HttpCall {
  const { route } = request;
  return {
    url: `${GEMINI_API_BASE}/models/${model}:generateContent`,
    headers: { "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: request.system }] },
      contents: [
        {
          role: "user",
          parts: request.parts.map((part) =>
            part.type === "text"
              ? { text: part.text }
              : { inlineData: { mimeType: part.mimeType, data: part.base64 } },
          ),
        },
      ],
      generationConfig: {
        temperature: route.temperature,
        maxOutputTokens: route.maxOutputTokens,
        responseMimeType: "application/json",
        ...(request.responseSchema
          ? { responseSchema: request.responseSchema }
          : {}),
        thinkingConfig: thinkingConfigFor(route, model),
      },
    }),
  };
}

function groqCall(
  key: string,
  model: string,
  request: TransportRequest,
): HttpCall {
  const { route } = request;
  return {
    url: GROQ_CHAT_URL,
    headers: { Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      temperature: route.temperature,
      max_tokens: route.maxOutputTokens,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: chatContent(request.parts) },
      ],
    }),
  };
}

function canRead(provider: AiProvider, request: TransportRequest): boolean {
  return (
    provider === "gemini" ||
    request.parts.every(
      (part) =>
        part.type === "text" || CHAT_IMAGE_MIME_TYPES.has(part.mimeType),
    )
  );
}

function toGatewayError(
  error: AttemptError,
  provider: AiProvider,
): AiGatewayError {
  const code: AiErrorCode =
    error.kind === "rate_limited"
      ? "rate_limited"
      : error.kind === "timeout"
        ? "timeout"
        : "provider_error";
  return new AiGatewayError(code, `${provider} ${error.kind}`, {
    provider,
    status: error.status ?? undefined,
  });
}

interface ProviderPlan {
  step: ChainStep;
  keys: string[];
  call: (key: string) => HttpCall;
  parse: (body: unknown) => ParsedReply;
}

/** The step as a runnable plan, or `null` when its key is missing or it cannot read the input. */
function planFor(
  step: ChainStep,
  request: TransportRequest,
): ProviderPlan | null {
  if (!canRead(step.provider, request)) return null;
  const { model } = step;
  switch (step.provider) {
    case "anthropic": {
      const key = getAnthropicApiKey();
      return key
        ? {
            step,
            keys: [key],
            call: (k) =>
              anthropicCall(ANTHROPIC_MESSAGES_URL, k, model, request),
            parse: parseAnthropicReply,
          }
        : null;
    }
    case "openai": {
      const key = getOpenAiApiKey();
      return key
        ? {
            step,
            keys: [key],
            call: (k) => openAiCall(OPENAI_CHAT_URL, k, model, request),
            parse: parseChatReply,
          }
        : null;
    }
    case "gemini": {
      const keys = getGeminiApiKeys();
      return keys.length > 0
        ? {
            step,
            keys,
            call: (k) => geminiCall(k, model, request),
            parse: parseGeminiReply,
          }
        : null;
    }
    case "groq": {
      const key = getGroqApiKey();
      return key
        ? {
            step,
            keys: [key],
            call: (k) => groqCall(k, model, request),
            parse: parseChatReply,
          }
        : null;
    }
  }
}

/** A slow provider cannot spend the time the later ones need. */
function providerDeadline(
  deadline: number,
  laterProviders: number,
  now: number,
): number {
  return Math.max(
    deadline - laterProviders * LATER_PROVIDER_RESERVE_MS,
    Math.min(deadline, now + LATER_PROVIDER_RESERVE_MS),
  );
}

/**
 * Tries the route's chain in order. A provider that returns a credit or quota
 * error is skipped for `CREDIT_BREAKER_WINDOW_MS`. Any failure moves on to the
 * next provider, except a Gemini or Groq 4xx other than 404 (a retired model),
 * which stops the chain. One deadline covers every provider.
 */
export async function callModel(
  request: TransportRequest,
  deps: TransportDeps = defaultDeps,
): Promise<TransportResult> {
  const configured = request.route.chain.flatMap((step) => {
    const plan = planFor(step, request);
    return plan ? [plan] : [];
  });
  if (configured.length === 0) {
    throw new AiGatewayError(
      "not_configured",
      "No AI provider keys configured",
    );
  }
  const skipped = new Set(request.skipProviders);
  const plans = configured.filter((plan) => !skipped.has(plan.step.provider));
  if (plans.length === 0) {
    throw new AiGatewayError(
      "invalid_output",
      "Every provider returned invalid output",
    );
  }

  const startedAt = deps.now();
  const deadline = startedAt + (request.deadlineMs ?? request.route.deadlineMs);
  const open = plans.filter(
    (plan) => (breakerOpenUntil.get(plan.step.provider) ?? 0) <= startedAt,
  );
  const runnable = open.length > 0 ? open : plans;
  let lastFailure: { error: AttemptError; provider: AiProvider } | null = null;

  for (const [index, plan] of runnable.entries()) {
    const { provider, model } = plan.step;
    const now = deps.now();
    const laterProviders = runnable.length - 1 - index;
    const options = {
      timeoutMs: request.route.timeoutMs,
      deadline: providerDeadline(deadline, laterProviders, now),
      onWastedUsage: (usage: TransportUsage) =>
        request.onWastedUsage?.(provider, usage),
    };
    try {
      const reply = await withRetries(
        provider,
        plan.keys,
        plan.call,
        plan.parse,
        options,
        deps,
      );
      return {
        ...reply,
        provider,
        model,
        latencyMs: deps.now() - startedAt,
        fallbackUsed: plan !== configured[0],
      };
    } catch (error) {
      if (!(error instanceof AttemptError)) throw error;
      lastFailure = { error, provider };
      if (error.kind === "credits") {
        breakerOpenUntil.set(provider, deps.now() + CREDIT_BREAKER_WINDOW_MS);
      }
      if (
        error.kind === "bad_request" &&
        error.status !== 404 &&
        !PAID_PROVIDERS.has(provider)
      ) {
        break;
      }
    }
  }

  throw lastFailure
    ? toGatewayError(lastFailure.error, lastFailure.provider)
    : new AiGatewayError("provider_error");
}

/* -------------------------------------------------------------------------- */
/* Tool calling + streaming (assistant)                                       */
/* -------------------------------------------------------------------------- */

export interface ToolTransportRequest extends ToolRequest {
  deadlineMs?: number;
  signal?: AbortSignal;
  /**
   * Try this provider first. The loop sets it after a failover so the next
   * rounds of the turn stay on the provider that answered, instead of waiting
   * on the failing one again and handing it another provider's tool calls.
   */
  preferProvider?: AiProvider;
  /**
   * Providers that already failed earlier in this turn. They are skipped unless
   * nothing else is configured, so a provider that failed is not handed another
   * provider's tool calls on a later round.
   */
  avoidProviders?: AiProvider[];
  /** An attempt that was billed but gave an unusable reply, so the caller can meter it. */
  onWastedUsage?: (provider: AiProvider, usage: TransportUsage) => void;
}

export interface ToolTransportResult extends ToolTurn {
  provider: AiProvider;
  model: string;
  latencyMs: number;
  fallbackUsed: boolean;
  /** Providers that failed in this call before one answered. */
  failedProviders: AiProvider[];
}

export interface StreamSink {
  onDelta: (delta: StreamDelta) => void | Promise<void>;
}

interface ToolPlan {
  step: ChainStep;
  keys: string[];
  call: (key: string, stream: boolean) => HttpCall;
  parse: (body: unknown) => ToolTurn;
  reader: () => ToolStreamReader;
}

/** The step as a tool plan, or `null` when its key is missing or it has no tool adapter. */
function toolPlanFor(
  step: ChainStep,
  request: ToolTransportRequest,
): ToolPlan | null {
  const { model } = step;
  switch (step.provider) {
    case "anthropic": {
      const key = getAnthropicApiKey();
      return key
        ? {
            step,
            keys: [key],
            call: (k, stream) =>
              anthropicToolCall(
                ANTHROPIC_MESSAGES_URL,
                k,
                model,
                request,
                stream,
              ),
            parse: parseAnthropicToolReply,
            reader: anthropicToolStream,
          }
        : null;
    }
    case "openai": {
      const key = getOpenAiApiKey();
      return key
        ? {
            step,
            keys: [key],
            call: (k, stream) =>
              openAiToolCall(OPENAI_CHAT_URL, k, model, request, stream),
            parse: parseOpenAiToolReply,
            reader: openAiToolStream,
          }
        : null;
    }
    case "gemini": {
      const keys = getGeminiApiKeys();
      return keys.length > 0
        ? {
            step,
            keys,
            call: (k, stream) =>
              geminiToolCall(
                `${GEMINI_API_BASE}/models/${model}${
                  stream ? ":streamGenerateContent?alt=sse" : ":generateContent"
                }`,
                k,
                request,
                thinkingConfigFor(request.route, model),
              ),
            parse: parseGeminiToolReply,
            reader: geminiToolStream,
          }
        : null;
    }
    case "groq":
      return null;
  }
}

function parseSseBlock(block: string): unknown | null {
  const dataLines = block
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5).trimStart());
  if (dataLines.length === 0) return null;
  const payload = dataLines.join("\n").trim();
  if (!payload || payload === "[DONE]") return null;
  try {
    return JSON.parse(payload);
  } catch {
    return null;
  }
}

/**
 * One streaming request against one provider, rotating keys before the first
 * byte. Deltas go to `sink` as they arrive; the reader rebuilds the full reply.
 */
/** True for a Gemini stream event that carries a tool call. */
function hasToolCall(event: unknown): boolean {
  const reply = event as {
    candidates?: { content?: { parts?: { functionCall?: unknown }[] } }[];
  };
  return Boolean(
    reply.candidates?.[0]?.content?.parts?.some((part) => part.functionCall),
  );
}

async function streamOnce(
  plan: ToolPlan,
  sink: StreamSink,
  options: { timeoutMs: number; deadline: number; signal?: AbortSignal },
  deps: TransportDeps,
): Promise<ToolTurn> {
  const { provider } = plan.step;
  const ordered = keyOrder(provider, plan.keys);
  const deadlines = keyDeadlines(
    provider,
    plan.keys.length,
    options.deadline,
    deps.now(),
  );
  let lastError: AttemptError = new AttemptError("server");

  for (let k = 0; k < plan.keys.length; k += 1) {
    const key = ordered[k];
    const remaining = options.deadline - deps.now();
    if (remaining <= 1_000) throw new AttemptError("timeout");
    const headerBudget = deadlines[k] - deps.now();
    if (headerBudget <= 1_000) continue;
    if (options.signal?.aborted) throw new AttemptError("network");

    const timeout = AbortSignal.timeout(Math.min(options.timeoutMs, remaining));
    // A free key must answer in its share; the reply itself may run longer.
    const slowKey = new AbortController();
    const slowTimer =
      deadlines[k] < options.deadline
        ? setTimeout(() => slowKey.abort(), headerBudget)
        : undefined;
    const signal = AbortSignal.any([
      timeout,
      slowKey.signal,
      ...(options.signal ? [options.signal] : []),
    ]);
    const call = plan.call(key, true);

    let response: Response;
    try {
      response = await deps.fetch(call.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...call.headers },
        body: call.body,
        signal,
      });
    } catch {
      clearTimeout(slowTimer);
      lastError = new AttemptError(signal.aborted ? "timeout" : "network");
      if (lastError.retryable && k < plan.keys.length - 1) continue;
      throw lastError;
    }

    if (!response.ok) {
      const body = await response.json().catch(() => null);
      clearTimeout(slowTimer);
      lastError =
        body === null && signal.aborted
          ? new AttemptError("timeout")
          : new AttemptError(
              classifyStatus(provider, response.status, body),
              response.status,
              response.headers?.get?.("retry-after") ?? null,
            );
      if (
        (lastError.kind === "auth" ||
          lastError.kind === "rate_limited" ||
          lastError.kind === "server" ||
          lastError.kind === "timeout") &&
        k < plan.keys.length - 1
      ) {
        continue;
      }
      throw lastError;
    }
    if (!response.body) {
      clearTimeout(slowTimer);
      throw new AttemptError("empty");
    }

    const reader = plan.reader();
    const decoder = new TextDecoder();
    const stream = response.body.getReader();
    let buffer = "";
    // Until text or a tool call arrives, the free key is still on its share.
    let usable = false;
    const consume = async (block: string) => {
      const event = parseSseBlock(block);
      if (!event) return;
      const delta = reader.push(event);
      if (!usable && (delta || hasToolCall(event))) {
        usable = true;
        clearTimeout(slowTimer);
      }
      if (delta) await sink.onDelta(delta);
    };

    try {
      while (true) {
        const { done, value } = await stream.read();
        if (done) break;
        buffer = (buffer + decoder.decode(value, { stream: true })).replace(
          /\r\n/g,
          "\n",
        );
        let boundary = buffer.indexOf("\n\n");
        while (boundary >= 0) {
          const block = buffer.slice(0, boundary);
          buffer = buffer.slice(boundary + 2);
          await consume(block);
          boundary = buffer.indexOf("\n\n");
        }
      }
      if (buffer.trim()) await consume(buffer);
    } catch (error) {
      await stream.cancel().catch(() => undefined);
      if (error instanceof AttemptError) throw error;
      lastError = new AttemptError(signal.aborted ? "timeout" : "network");
      // Nothing reached the sink yet, so the next key can still answer.
      if (!usable && !options.signal?.aborted && k < plan.keys.length - 1) {
        continue;
      }
      throw lastError;
    } finally {
      clearTimeout(slowTimer);
    }
    return reader.finish();
  }
  throw lastError;
}

/**
 * Runs `attempt` down the route's chain with the same failover rules as
 * `callModel`: credit breaker, deadline slices, and a Gemini 4xx stopping the
 * chain. Aborting the signal ends the call at once.
 */
async function runToolChain(
  request: ToolTransportRequest,
  deps: TransportDeps,
  attempt: (
    plan: ToolPlan,
    options: { timeoutMs: number; deadline: number; signal?: AbortSignal },
  ) => Promise<ToolTurn>,
  canFailOver: () => boolean = () => true,
): Promise<ToolTransportResult> {
  const configured = request.route.chain.flatMap((step) => {
    const plan = toolPlanFor(step, request);
    return plan ? [plan] : [];
  });
  if (configured.length === 0) {
    throw new AiGatewayError(
      "not_configured",
      "No AI provider keys configured",
    );
  }
  if (request.signal?.aborted) throw new AiGatewayError("aborted", "aborted");

  const startedAt = deps.now();
  const deadline = startedAt + (request.deadlineMs ?? request.route.deadlineMs);
  const open = configured.filter(
    (plan) => (breakerOpenUntil.get(plan.step.provider) ?? 0) <= startedAt,
  );
  const usableAll = open.length > 0 ? open : configured;
  const fresh = usableAll.filter(
    (plan) => !request.avoidProviders?.includes(plan.step.provider),
  );
  const usable = fresh.length > 0 ? fresh : usableAll;
  const preferred = usable.find(
    (plan) => plan.step.provider === request.preferProvider,
  );
  const runnable = preferred
    ? [preferred, ...usable.filter((plan) => plan !== preferred)]
    : usable;
  let lastFailure: { error: AttemptError; provider: AiProvider } | null = null;
  const failedProviders: AiProvider[] = [];

  for (const [index, plan] of runnable.entries()) {
    const { provider, model } = plan.step;
    const laterProviders = runnable.length - 1 - index;
    try {
      const turn = await attempt(plan, {
        timeoutMs: request.route.timeoutMs,
        deadline: providerDeadline(deadline, laterProviders, deps.now()),
        signal: request.signal,
      });
      return {
        ...turn,
        provider,
        model,
        latencyMs: deps.now() - startedAt,
        fallbackUsed: plan !== configured[0],
        failedProviders,
      };
    } catch (error) {
      if (request.signal?.aborted) {
        throw new AiGatewayError("aborted", "aborted");
      }
      if (!(error instanceof AttemptError)) throw error;
      if (!canFailOver()) throw toGatewayError(error, provider);
      lastFailure = { error, provider };
      failedProviders.push(provider);
      if (error.kind === "credits") {
        breakerOpenUntil.set(provider, deps.now() + CREDIT_BREAKER_WINDOW_MS);
      }
      if (error.kind === "bad_request" && !PAID_PROVIDERS.has(provider)) break;
    }
  }
  throw lastFailure
    ? toGatewayError(lastFailure.error, lastFailure.provider)
    : new AiGatewayError("provider_error");
}

/**
 * One model round with tools down the route's chain (Claude, OpenAI, Gemini as
 * the route orders them). Returns the neutral reply; the loop appends
 * `message` to its history so each provider can echo its own blocks back.
 */
export function callModelWithTools(
  request: ToolTransportRequest,
  deps: TransportDeps = defaultDeps,
): Promise<ToolTransportResult> {
  return runToolChain(request, deps, (plan, options) =>
    withRetries(
      plan.step.provider,
      plan.keys,
      (key) => plan.call(key, false),
      plan.parse,
      {
        ...options,
        onWastedUsage: (usage) =>
          request.onWastedUsage?.(plan.step.provider, usage),
      },
      deps,
    ),
  );
}

/**
 * Streams one round. Deltas reach `sink` as they arrive. Failover is allowed
 * only until the first delta: after that the caller has already shown text, so
 * a failure surfaces instead of starting another provider's answer.
 */
export function streamModelWithTools(
  request: ToolTransportRequest,
  sink: StreamSink,
  deps: TransportDeps = defaultDeps,
): Promise<ToolTransportResult> {
  let emitted = false;
  const guarded: StreamSink = {
    onDelta: (delta) => {
      emitted = true;
      return sink.onDelta(delta);
    },
  };
  return runToolChain(
    request,
    deps,
    async (plan, options) => {
      try {
        return await streamOnce(plan, guarded, options, deps);
      } catch (error) {
        if (error instanceof AttemptError && error.usage) {
          request.onWastedUsage?.(plan.step.provider, error.usage);
        }
        throw error;
      }
    },
    () => !emitted,
  );
}
