# AI platform

Part of [`docs/PROJECT.md`](../PROJECT.md). Assistant: [`ai-assistant.md`](./ai-assistant.md). Plan: [`workflow/for-testing/ai-platform-and-receipt-autofill.md`](../workflow/for-testing/ai-platform-and-receipt-autofill.md).

Kame Lends uses AI to **pre-fill forms**, never to save data by itself. A person always reviews and confirms. The design follows the Kame Homes gateway and leaves out its SaaS layers (plans, credits, wallets). It also avoids the Kame Ops gaps (client-supplied storage paths, forgeable AI results, auto-apply, no dedupe, no usage log).

## Layers

```
feature (receipt-extraction.ts)        assistant (agent/turn.ts)
  → client.ts       kill switch · daily cap · cache · zod validation + 1 repair retry · metering
    → transport.ts  only file that names providers · timeouts · retries · key rotation · provider chain · credit breaker · tools · SSE
      → Claude → OpenAI → Gemini → Groq (receipts) · Gemini → Claude → OpenAI (assistant)
```

Each feature has an ordered **provider chain** in `features.ts`. A provider with no key is dropped, so with only `GEMINI_API_KEY(S)` set the chain is just Gemini, as before. Gemini tries the free keys in `GEMINI_API_KEYS` first (the start key rotates per call), then the paid `GEMINI_API_KEY` last. Claude and OpenAI go first because they are paid from the monthly API credits; the free Gemini keys are the safety net that runs out. The assistant tool loop runs the same way, but its chain is Gemini, Claude, OpenAI: Claude and OpenAI have not passed the assistant evals, so they answer only when Gemini fails (`AI_ASSISTANT_PROVIDER_ORDER` flips or trims it). The server guard (`assertFeatureEnabled`) rejects assistant requests with `not_configured` unless a Claude, OpenAI or Gemini key is set (a Groq key alone is not enough, since Groq has no tool adapter). Tool results (borrower and investor names, loan details) therefore go to Anthropic and OpenAI as well as Google.

| File (`src/lib/server/ai/`)                               | Role                                                                                                                                                                                                                                                                                           |
| --------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `config.ts`                                               | Env: keys (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GEMINI_API_KEY(S)`, `GROQ_API_KEY`), `AI_ENABLED`, `AI_DISABLED_FEATURES`, `AI_DAILY_CALLS_PER_USER`, `AI_RESPONSE_CACHE_DISABLED`; assistant caps/rollout; `getAiStatus()`                                                                 |
| `features.ts`                                             | Feature ids and the provider chain: model and price per step, `maxOutputTokens`, thinking level, per-attempt timeout, whole-call `deadlineMs`, env model overrides                                                                                                                             |
| `transport.ts`                                            | Provider hosts, key rotation, retries, the chain loop with failover and the credit breaker, one whole-call deadline; `callModelWithTools` and `streamModelWithTools` run the assistant's tool rounds down the same chain (Gemini, Claude, OpenAI; no failover once a streamed token was shown) |
| `transport-anthropic.ts`                                  | Anthropic Messages request (`x-api-key`, base64 image blocks, `output_config.format` JSON schema) and reply parsing                                                                                                                                                                            |
| `transport-openai.ts`                                     | OpenAI Chat Completions request (`json_schema` strict, `image_url` data URIs) and reply parsing, shared with Groq                                                                                                                                                                              |
| `tool-messages.ts`, `tool-anthropic.ts`, `tool-openai.ts` | Provider-neutral assistant tool-loop messages (text, image, `tool_call`, `tool_result`), and the Claude (`tool_use` / `tool_result`) and OpenAI (`tool_calls` / `tool` role) request, reply and stream-delta adapters. Claude thinking blocks are echoed back untouched                        |
| `json-schema.ts`                                          | Converts the Gemini response schema to strict JSON Schema for Claude and OpenAI                                                                                                                                                                                                                |
| `client.ts`                                               | `generateStructured()` for structured features; `runAgentTurn()` for agent profiles                                                                                                                                                                                                            |
| `agent/*`                                                 | Bounded loop, context, registry, facts/number tokens, verifier, SSE encoder, thread memory                                                                                                                                                                                                     |
| `tools/*`                                                 | Read-only assistant tools. Guarded by `check:ai-tools`                                                                                                                                                                                                                                         |
| `prompt.ts`, `prompts/*.ts`                               | Versioned prompts (`id` + `version`), `DOCUMENT_INJECTION_RULE`                                                                                                                                                                                                                                |
| `usage.ts`                                                | `ai_usage_events` row + one structured log line per call; daily turn/cost helpers                                                                                                                                                                                                              |
| `cache.ts`                                                | `ai_response_cache` (sha256 of user + prompt@version + model + input), 30-day TTL, lazy sweep                                                                                                                                                                                                  |
| `errors.ts`                                               | `AiGatewayError` codes and friendly messages                                                                                                                                                                                                                                                   |

`scripts/check-ai-gateway.mjs` (`bun run check:ai-gateway`, CI and CD) fails if a provider host appears outside `transport.ts` or an API key is put in a URL query string. `scripts/check-ai-tools.mjs` (`bun run check:ai-tools`) fails if a tool under `src/lib/server/ai/tools/` writes to the DB, calls `fetch`, reads fs/env, or declares a non-read capability.

## Retry and fallback rules

Gemini and Groq keep their retry: one retry on the same key, then the next key. A 429 skips that retry and moves straight to the next key when one is left, so rate-limited free keys do not use up the time the paid Gemini key needs. When a paid key is set, the free keys also share a deadline that leaves it 6 s, and with about 7 s or less left they are skipped. On a stream, a free key stays on that share until text or a tool call arrives. Claude and OpenAI have one key and get one attempt; the chain moves on at once.

| Failure                                                                                                 | Action                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Credits or quota exhausted (Claude 400 "credit balance is too low" or 402, OpenAI `insufficient_quota`) | Next provider, and skip this one for 10 minutes (in-memory, per server instance)                                                                                                     |
| 429, 5xx (incl. Claude 529), timeout, network                                                           | Gemini and Groq: retry once with backoff, then next (a 429 goes to the next key at once while one is left). Claude and OpenAI: next provider at once                                 |
| 401 / 403 / Gemini 400 `API_KEY_INVALID`                                                                | Next key, then next provider                                                                                                                                                         |
| Empty reply (safety block, refusal)                                                                     | Next key, then next provider; tokens the provider billed are still metered                                                                                                           |
| Claude or OpenAI 4xx (bad request, retired model)                                                       | Next provider, no retry on the same one (a wrong request shape must not turn scanning off)                                                                                           |
| Gemini or Groq 404 (retired or unknown model), structured calls                                         | Next provider, like a 5xx: the model name is wrong, not the input                                                                                                                    |
| Gemini or Groq other 4xx                                                                                | Stop the chain: the input itself is wrong, so there is nothing left to try                                                                                                           |
| Image type the provider cannot read (HEIC)                                                              | Skip the provider (Claude, OpenAI and Groq take JPEG / PNG / GIF / WebP; Gemini takes more)                                                                                          |
| Every provider is skipped by the breaker                                                                | Try them anyway                                                                                                                                                                      |
| Reply fails the zod schema                                                                              | One repair call with the issues, sent to the provider that wrote the reply; still invalid: next provider (same checks), `invalid_output` (with the validation issues) after the last |

One absolute deadline (`deadlineMs`, 55s) covers the whole call; the first call, the repair and every failover each get only the time that is left. Each attempt gets `min(timeoutMs, time left)`, and each provider's share is cut by 6 s for every later provider, so a slow Claude cannot use up the time Gemini needs. `ai_usage_events.provider` records the provider that answered and `fallback_used` is true when it was not the first one in the chain. Cost uses that provider's price.

## Controls

| Env                                   | Default                   | Effect                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------------------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ANTHROPIC_API_KEY`                   | unset                     | Adds Claude to the chain (first for receipts)                                                                                                                                                                                                                                                                                                                                         |
| `OPENAI_API_KEY`                      | unset                     | Adds OpenAI to the chain (second for receipts)                                                                                                                                                                                                                                                                                                                                        |
| `AI_ASSISTANT_PROVIDER_ORDER`         | `gemini,anthropic,openai` | Reorders or trims the assistant chain (providers left out are dropped)                                                                                                                                                                                                                                                                                                                |
| `<PROVIDER>_MODEL_OVERRIDE_<FEATURE>` | unset                     | Swap one step's model without a deploy, e.g. `ANTHROPIC_MODEL_OVERRIDE_RECEIPT_EXTRACTION`                                                                                                                                                                                                                                                                                            |
| `AI_ENABLED`                          | on (with keys)            | `false` turns every AI feature off                                                                                                                                                                                                                                                                                                                                                    |
| `AI_DISABLED_FEATURES`                | none                      | Comma list, e.g. `receipt_extraction`                                                                                                                                                                                                                                                                                                                                                 |
| `AI_DAILY_CALLS_PER_USER`             | `300`                     | Model calls per user per rolling 24h; `0` = unlimited                                                                                                                                                                                                                                                                                                                                 |
| `AI_RESPONSE_CACHE_DISABLED`          | off                       | `1` skips the cache                                                                                                                                                                                                                                                                                                                                                                   |
| `AI_ASSISTANT_ROLLOUT`                | `owner`                   | `owner` (admin role) or `all`                                                                                                                                                                                                                                                                                                                                                         |
| `AI_DISABLED_TOOLS`                   | none                      | Comma list of assistant tool names                                                                                                                                                                                                                                                                                                                                                    |
| `AI_ASSISTANT_DAILY_TURNS_PER_USER`   | `60`                      | User questions per rolling 24h; `0` = unlimited                                                                                                                                                                                                                                                                                                                                       |
| `AI_DAILY_COST_USD_PER_USER`          | `1`                       | Spend per user per rolling 24h, counted per feature (assistant and receipt scans each have their own pool). Receipt scans are checked only while the chain holds Claude or OpenAI; over budget returns `quota_exceeded`. The check reads the spend before the call, so scans started at the same moment can overshoot by about one scan each; the cap is approximate. `0` = unlimited |
| `AI_ASSISTANT_TURN_TOKEN_CEILING`     | `60000`                   | Input + output tokens per turn                                                                                                                                                                                                                                                                                                                                                        |
| `AI_ASSISTANT_RETENTION_DAYS`         | `90`                      | Conversation retention before the lazy sweep                                                                                                                                                                                                                                                                                                                                          |

Per-path request rate limiting (`src/lib/server/rate-limit.ts`, 30/min/user) also covers `/api/ai/receipt-extraction` and `/api/ai/assistant`.

## Cost and privacy

- Receipt extraction chain (prices per 1M tokens in / out, checked 2026-12-20): `claude-sonnet-5-5` ($2 / $10), `gpt-5.5` ($5 / $30), `gemini-3.5-flash-lite` ($0.30 / $2.50), Llama 4 Scout on Groq ($0.11 / $0.34). A compressed receipt (≤1600px) is roughly 1–2k input tokens, so about **$0.01 per scan on Claude** and $0.001 on Gemini. Re-uploading the same image is a cache hit (no cost).
- Claude and OpenAI are reasoning models: Claude runs with `effort: low` and no custom temperature, OpenAI with `reasoning_effort: low` (`none` when it has function tools, which gpt-5.4-mini requires) and `max_completion_tokens`; both get twice the route's output budget for thinking tokens.
- Claude and OpenAI API data is not used for training by default, which suits receipts better than the Gemini free tier.
- The public privacy page (`src/routes/privacy/+page.svelte`) names Anthropic, OpenAI, Google and Groq as the AI processors and says what each feature sends. Update it when a provider joins or leaves a chain.
- Assistant: `gemini-3.8-flash` (thinking level `medium`), then Claude Sonnet 5.5, then `gpt-5.4-mini`, 6 rounds max. A turn is typically 2–3 rounds: roughly **one cent** on Gemini, **3–5 cents** on Claude (estimate, no prompt caching sent yet). Caps stop runaway use.
- `ai_usage_events` stores tokens, estimated USD, latency, provider, model, prompt id/version, status, error code, fallback, cache hit. No prompt or reply text, no names.
- Logs print one JSON line (`ai.<feature>.<status>`) with the same fields. Receipt summaries are never logged.
- **Use a paid-tier Gemini key in production.** Free-tier data may be used by Google to improve products, and receipts contain names and account numbers.
- Text inside images is treated as evidence, never instructions (`DOCUMENT_INJECTION_RULE`). Prompt hints (lender and borrower names) come from the owner's CRM on the server, never from client text.

Useful query:

```sql
select feature, provider, status, count(*), sum(est_cost_usd), avg(latency_ms)::int,
       sum(case when fallback_used then 1 else 0 end) as fallbacks,
       sum(case when cache_hit then 1 else 0 end) as cache_hits
from ai_usage_events
where created_at > now() - interval '7 days'
group by 1, 2, 3 order by 1, 2, 3;
```

## Adding an agent profile

For a conversational or non-interactive agent (briefing, reminder draft, contract summary):

1. Add the feature id and route in `features.ts` (a tool feature's chain can hold Claude, OpenAI and Gemini; Groq has no tool adapter).
2. Add a versioned prompt in `prompts/`, a toolset in `ai/tools/index.ts` (or a sibling), and a profile entry if it needs its own caps. Tools stay read-only until the three-tier write design exists.
3. Call `runAgentTurn()` from the server, or `runAssistantLoop()` directly for a non-streaming job. Keep the context derived from the session.
4. Reuse `ai_messages` with `agent = '<profile>'` for threads, or `ai_usage_events` only for one-shot jobs.
5. Add eval cases to `evals/assistant/` (one dataset folder per profile), run `bun run eval:assistant`, and update the route guide.

## Adding an AI feature

1. Add the id to `AI_FEATURES` and a route in `features.ts`.
2. Write `prompts/<feature>.ts` with `definePrompt({ id, version, build })`, a Gemini `responseSchema`, and a zod schema for the reply. Bump `version` whenever the prompt or schema changes (it is part of the cache key).
3. Call `generateStructured()` from a server module. Catch `AiGatewayError` and return `{ success: false, error: aiErrorMessage(code), code }`. Never throw to the UI.
4. Expose it through a `+server.ts` endpoint with `getSession`, zod body validation, and ownership checks. Add the path to `HIGH_COST_PREFIXES` in `rate-limit.ts`.
5. Gate the UI on `useAiStatus()` (`src/lib/ai-status.svelte.ts`). AI output fills a form or a review step; the user confirms before anything is saved.
6. Unit-test the parser and mapping with a mocked `callModel` (see `receipt-extraction.test.ts`, `client.test.ts`). E2E: mock the endpoint with `page.route`.
7. Update this doc, `docs/PROJECT.md`, and the route guide.

## Receipt extraction

See `docs/PROJECT.md` → "AI receipt scanning" and "Payment receipts (UI)", and [`guides/routes/loans-detail.md`](../guides/routes/loans-detail.md).
