import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/server/read-env", () => ({
  readEnv: (name: string) => process.env[name]?.trim() || undefined,
}));

import { RECEIPT_RESPONSE_SCHEMA } from "./prompts/receipt-extraction";
import { AI_FEATURE_ROUTES } from "./features";
import {
  CREDIT_BREAKER_WINDOW_MS,
  callModel,
  resetKeyRotationForTests,
  type TransportDeps,
  type TransportRequest,
} from "./transport";

const route = AI_FEATURE_ROUTES.receipt_extraction;

const request: TransportRequest = {
  route,
  system: "system prompt",
  parts: [
    { type: "text", text: "read" },
    { type: "image", mimeType: "image/jpeg", base64: "AAAA" },
  ],
  responseSchema: RECEIPT_RESPONSE_SCHEMA,
};

/* Recorded reply shapes (trimmed) from each provider's API. */
const claudeOk = (text = '{"ok":"claude"}') => ({
  ok: true,
  status: 200,
  headers: new Headers(),
  json: async () => ({
    id: "msg_01",
    type: "message",
    role: "assistant",
    model: "claude-sonnet-5-5",
    content: [
      { type: "thinking", thinking: "" },
      { type: "text", text },
    ],
    stop_reason: "end_turn",
    usage: { input_tokens: 1200, output_tokens: 80 },
  }),
});

const openAiOk = (text = '{"ok":"openai"}') => ({
  ok: true,
  status: 200,
  headers: new Headers(),
  json: async () => ({
    id: "chatcmpl-1",
    object: "chat.completion",
    choices: [
      {
        index: 0,
        finish_reason: "stop",
        message: { role: "assistant", content: text },
      },
    ],
    usage: { prompt_tokens: 900, completion_tokens: 60 },
  }),
});

const geminiOk = (text = '{"ok":"gemini"}') => ({
  ok: true,
  status: 200,
  headers: new Headers(),
  json: async () => ({
    candidates: [{ content: { parts: [{ text }] } }],
    usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 20 },
  }),
});

function httpError(status: number, body: unknown = {}) {
  return {
    ok: false,
    status,
    headers: new Headers(),
    json: async () => body,
  };
}

const anthropicError = (status: number, type: string, message = "") =>
  httpError(status, { type: "error", error: { type, message } });

const openAiError = (status: number, code: string, type = code) =>
  httpError(status, { error: { message: "x", type, code } });

function hostOf(call: unknown[]): string {
  return new URL(String(call[0])).host;
}

function setup(now = { value: 0 }) {
  const fetchMock = vi.fn();
  const deps: TransportDeps = {
    fetch: fetchMock as unknown as typeof fetch,
    sleep: vi.fn(async () => {}),
    now: () => now.value,
    random: () => 0,
  };
  return { fetchMock, deps, now };
}

const KEYS = [
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GEMINI_API_KEYS",
  "GROQ_API_KEY",
];

describe("provider chain", () => {
  const original = { ...process.env };

  beforeEach(() => {
    resetKeyRotationForTests();
    for (const key of KEYS) delete process.env[key];
  });

  afterEach(() => {
    process.env = { ...original };
  });

  describe("Anthropic transport", () => {
    it("sends a Messages request with a strict JSON schema and reads text blocks", async () => {
      process.env.ANTHROPIC_API_KEY = "ant-key";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(claudeOk());

      const result = await callModel(request, deps);

      expect(result).toMatchObject({
        text: '{"ok":"claude"}',
        provider: "anthropic",
        model: "claude-sonnet-5-5",
        fallbackUsed: false,
        usage: { inputTokens: 1200, outputTokens: 80 },
      });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://api.anthropic.com/v1/messages");
      expect(init.headers["x-api-key"]).toBe("ant-key");
      expect(init.headers["anthropic-version"]).toBe("2023-06-01");
      const body = JSON.parse(init.body);
      expect(body.model).toBe("claude-sonnet-5-5");
      expect(body.system).toBe("system prompt");
      expect(body.temperature).toBeUndefined();
      expect(body.tool_choice).toBeUndefined();
      expect(body.messages[0].content[1]).toEqual({
        type: "image",
        source: { type: "base64", media_type: "image/jpeg", data: "AAAA" },
      });
      const schema = body.output_config.format.schema;
      expect(body.output_config.format.type).toBe("json_schema");
      expect(schema.type).toBe("object");
      expect(schema.additionalProperties).toBe(false);
      expect(schema.required).toEqual([
        "verdict",
        "confidence",
        "summary",
        "transactions",
      ]);
      const transaction = schema.properties.transactions.items;
      expect(transaction.required).toContain("reference_number");
      expect(transaction.properties.reference_number).toEqual({
        anyOf: [{ type: "string" }, { type: "null" }],
      });
    });

    it("treats a reply with no text as a failure", async () => {
      process.env.ANTHROPIC_API_KEY = "ant-key";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue({
        ...claudeOk(),
        json: async () => ({ content: [], stop_reason: "refusal" }),
      });
      await expect(callModel(request, deps)).rejects.toMatchObject({
        code: "provider_error",
        provider: "anthropic",
      });
    });
  });

  describe("tokens billed for empty replies", () => {
    const claudeEmpty = () => ({
      ...claudeOk(),
      json: async () => ({
        content: [{ type: "thinking", thinking: "" }],
        stop_reason: "max_tokens",
        usage: { input_tokens: 1500, output_tokens: 700 },
      }),
    });
    const openAiEmpty = () => ({
      ...openAiOk(),
      json: async () => ({
        choices: [{ message: { role: "assistant", content: "" } }],
        usage: { prompt_tokens: 1100, completion_tokens: 400 },
      }),
    });

    it("reports Claude's and OpenAI's spent tokens before the chain moves on", async () => {
      process.env.ANTHROPIC_API_KEY = "a";
      process.env.OPENAI_API_KEY = "o";
      process.env.GEMINI_API_KEY = "g";
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) => {
        if (String(url).includes("anthropic")) return claudeEmpty();
        if (String(url).includes("openai")) return openAiEmpty();
        return geminiOk();
      });
      const wasted: Array<[string, unknown]> = [];

      const result = await callModel(
        {
          ...request,
          onWastedUsage: (provider, usage) => wasted.push([provider, usage]),
        },
        deps,
      );

      expect(result.provider).toBe("gemini");
      expect(wasted).toEqual([
        ["anthropic", { inputTokens: 1500, outputTokens: 700 }],
        ["openai", { inputTokens: 1100, outputTokens: 400 }],
      ]);
    });

    it("reports the spend even when every provider fails", async () => {
      process.env.ANTHROPIC_API_KEY = "a";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(claudeEmpty());
      const onWastedUsage = vi.fn();

      await expect(
        callModel({ ...request, onWastedUsage }, deps),
      ).rejects.toMatchObject({ code: "provider_error" });
      expect(onWastedUsage).toHaveBeenCalledOnce();
      expect(onWastedUsage).toHaveBeenCalledWith("anthropic", {
        inputTokens: 1500,
        outputTokens: 700,
      });
    });

    it("reports the tokens of an empty Gemini reply", async () => {
      process.env.GEMINI_API_KEY = "g";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue({
        ...geminiOk(),
        json: async () => ({
          candidates: [{ finishReason: "MAX_TOKENS" }],
          usageMetadata: {
            promptTokenCount: 800,
            candidatesTokenCount: 0,
            thoughtsTokenCount: 500,
          },
        }),
      });
      const onWastedUsage = vi.fn();

      await expect(
        callModel({ ...request, onWastedUsage }, deps),
      ).rejects.toMatchObject({ code: "provider_error" });
      expect(onWastedUsage).toHaveBeenCalledWith("gemini", {
        inputTokens: 800,
        outputTokens: 500,
      });
    });

    it("reports nothing for failures that bill no tokens", async () => {
      process.env.ANTHROPIC_API_KEY = "a";
      process.env.GEMINI_API_KEY = "g";
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("anthropic")
          ? anthropicError(529, "overloaded_error")
          : geminiOk(),
      );
      const onWastedUsage = vi.fn();
      await callModel({ ...request, onWastedUsage }, deps);
      expect(onWastedUsage).not.toHaveBeenCalled();
    });
  });

  describe("OpenAI transport", () => {
    it("sends a strict json_schema chat request with a data URI image", async () => {
      process.env.OPENAI_API_KEY = "oai-key";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(openAiOk());

      const result = await callModel(request, deps);

      expect(result).toMatchObject({
        text: '{"ok":"openai"}',
        provider: "openai",
        model: "gpt-5.5",
        fallbackUsed: false,
        usage: { inputTokens: 900, outputTokens: 60 },
      });
      const [url, init] = fetchMock.mock.calls[0];
      expect(url).toBe("https://api.openai.com/v1/chat/completions");
      expect(init.headers.Authorization).toBe("Bearer oai-key");
      const body = JSON.parse(init.body);
      expect(body.model).toBe("gpt-5.5");
      expect(body.temperature).toBeUndefined();
      expect(body.max_completion_tokens).toBe(route.maxOutputTokens * 2);
      expect(body.response_format.type).toBe("json_schema");
      expect(body.response_format.json_schema.strict).toBe(true);
      expect(body.messages[0]).toEqual({
        role: "system",
        content: "system prompt",
      });
      expect(body.messages[1].content[1].image_url.url).toBe(
        "data:image/jpeg;base64,AAAA",
      );
    });

    it("treats a refusal with no content as a failure", async () => {
      process.env.OPENAI_API_KEY = "oai-key";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue({
        ...openAiOk(),
        json: async () => ({
          choices: [{ message: { content: null, refusal: "no" } }],
        }),
      });
      await expect(callModel(request, deps)).rejects.toMatchObject({
        provider: "openai",
      });
    });
  });

  describe("chain order and configuration", () => {
    it("tries Claude, then OpenAI, then Gemini, then Groq", async () => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        OPENAI_API_KEY: "o",
        GEMINI_API_KEY: "g",
        GROQ_API_KEY: "q",
      });
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("groq")
          ? openAiOk('{"ok":"groq"}')
          : httpError(500),
      );

      const result = await callModel(request, deps);

      expect(result).toMatchObject({ provider: "groq", fallbackUsed: true });
      expect(fetchMock.mock.calls.map(hostOf)).toEqual([
        "api.anthropic.com",
        "api.openai.com",
        "generativelanguage.googleapis.com",
        "generativelanguage.googleapis.com",
        "api.groq.com",
      ]);
    });

    it("with only a Gemini key behaves as before: Gemini only, not a fallback", async () => {
      process.env.GEMINI_API_KEY = "g";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(geminiOk());

      const result = await callModel(request, deps);

      expect(result).toMatchObject({ provider: "gemini", fallbackUsed: false });
      expect(fetchMock).toHaveBeenCalledTimes(1);
      expect(hostOf(fetchMock.mock.calls[0])).toBe(
        "generativelanguage.googleapis.com",
      );
    });

    it("drops a provider whose key is missing", async () => {
      process.env.OPENAI_API_KEY = "o";
      process.env.GEMINI_API_KEY = "g";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(openAiOk());

      const result = await callModel(request, deps);

      expect(result).toMatchObject({ provider: "openai", fallbackUsed: false });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("skips providers that cannot read the image type", async () => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        OPENAI_API_KEY: "o",
        GEMINI_API_KEY: "g",
      });
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(geminiOk());

      await callModel(
        {
          ...request,
          parts: [{ type: "image", mimeType: "image/heic", base64: "AAAA" }],
        },
        deps,
      );

      expect(fetchMock.mock.calls.map(hostOf)).toEqual([
        "generativelanguage.googleapis.com",
      ]);
    });

    it("throws not_configured when no provider can run", async () => {
      const { fetchMock, deps } = setup();
      await expect(callModel(request, deps)).rejects.toMatchObject({
        code: "not_configured",
      });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("failover rules", () => {
    beforeEach(() => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        OPENAI_API_KEY: "o",
      });
    });

    it.each([
      ["a 429 rate limit", () => anthropicError(429, "rate_limit_error")],
      ["a 529 overloaded", () => anthropicError(529, "overloaded_error")],
      ["a 500", () => anthropicError(500, "api_error")],
      ["a 401", () => anthropicError(401, "authentication_error")],
      ["a 403", () => anthropicError(403, "permission_error")],
      ["a network failure", () => new Error("down")],
      [
        "exhausted credits",
        () =>
          anthropicError(
            400,
            "invalid_request_error",
            "Your credit balance is too low to access the Anthropic API.",
          ),
      ],
      [
        "an empty reply",
        () => ({ ...claudeOk(), json: async () => ({ content: [] }) }),
      ],
    ])("moves to OpenAI at once on %s", async (_name, failure) => {
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) => {
        if (String(url).includes("anthropic")) {
          const value = failure();
          if (value instanceof Error) throw value;
          return value;
        }
        return openAiOk();
      });

      const result = await callModel(request, deps);

      expect(result).toMatchObject({ provider: "openai", fallbackUsed: true });
      const hosts = fetchMock.mock.calls.map(hostOf);
      expect(hosts).toEqual(["api.anthropic.com", "api.openai.com"]);
      expect(deps.sleep).not.toHaveBeenCalled();
    });

    it("fails over on OpenAI insufficient_quota", async () => {
      process.env.GEMINI_API_KEY = "g";
      delete process.env.ANTHROPIC_API_KEY;
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("openai")
          ? openAiError(429, "insufficient_quota")
          : geminiOk(),
      );
      const result = await callModel(request, deps);
      expect(result.provider).toBe("gemini");
    });

    it.each([
      [
        "a 400",
        () =>
          anthropicError(400, "invalid_request_error", "messages: bad shape"),
      ],
      ["a 404 retired model", () => anthropicError(404, "not_found_error")],
    ])(
      "moves a paid provider's %s to the next provider without retrying it",
      async (_name, failure) => {
        const { fetchMock, deps } = setup();
        fetchMock.mockImplementation(async (url: string) =>
          String(url).includes("anthropic") ? failure() : openAiOk(),
        );

        const result = await callModel(request, deps);

        expect(result).toMatchObject({
          provider: "openai",
          fallbackUsed: true,
        });
        expect(fetchMock.mock.calls.map(hostOf)).toEqual([
          "api.anthropic.com",
          "api.openai.com",
        ]);
      },
    );

    it("moves a Gemini 404 (retired model) on to Groq without retrying it", async () => {
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.OPENAI_API_KEY;
      Object.assign(process.env, { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" });
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("generativelanguage")
          ? httpError(404, { error: { message: "model not found" } })
          : openAiOk(),
      );

      const result = await callModel(request, deps);

      expect(result).toMatchObject({ provider: "groq", fallbackUsed: true });
      expect(fetchMock.mock.calls.map(hostOf)).toEqual([
        "generativelanguage.googleapis.com",
        "api.groq.com",
      ]);
    });

    it("stops the chain on a Gemini 400", async () => {
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.OPENAI_API_KEY;
      Object.assign(process.env, { GEMINI_API_KEY: "g", GROQ_API_KEY: "q" });
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(
        httpError(400, { error: { message: "bad" } }),
      );

      await expect(callModel(request, deps)).rejects.toMatchObject({
        code: "provider_error",
        provider: "gemini",
        status: 400,
      });
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("surfaces the last provider's failure when the whole chain fails", async () => {
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("anthropic")
          ? anthropicError(500, "api_error")
          : openAiError(429, "rate_limit_exceeded"),
      );
      await expect(callModel(request, deps)).rejects.toMatchObject({
        code: "rate_limited",
        provider: "openai",
      });
    });
  });

  describe("credit breaker", () => {
    const outOfCredits = () =>
      anthropicError(
        400,
        "invalid_request_error",
        "Your credit balance is too low to access the Anthropic API.",
      );

    beforeEach(() => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        OPENAI_API_KEY: "o",
      });
    });

    it("skips an exhausted provider until its window passes", async () => {
      const { fetchMock, deps, now } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("anthropic") ? outOfCredits() : openAiOk(),
      );

      await callModel(request, deps);
      expect(fetchMock.mock.calls.map(hostOf)).toEqual([
        "api.anthropic.com",
        "api.openai.com",
      ]);

      fetchMock.mockClear();
      now.value = CREDIT_BREAKER_WINDOW_MS - 1;
      const second = await callModel(request, deps);
      expect(fetchMock.mock.calls.map(hostOf)).toEqual(["api.openai.com"]);
      expect(second.fallbackUsed).toBe(true);

      fetchMock.mockClear();
      now.value = CREDIT_BREAKER_WINDOW_MS + 1;
      await callModel(request, deps);
      expect(fetchMock.mock.calls.map(hostOf)).toEqual([
        "api.anthropic.com",
        "api.openai.com",
      ]);
    });

    it("does not trip on a plain rate limit", async () => {
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("anthropic")
          ? anthropicError(429, "rate_limit_error")
          : openAiOk(),
      );
      await callModel(request, deps);
      fetchMock.mockClear();
      await callModel(request, deps);
      expect(hostOf(fetchMock.mock.calls[0])).toBe("api.anthropic.com");
    });

    it("tries every provider anyway when all are tripped", async () => {
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        String(url).includes("anthropic")
          ? outOfCredits()
          : openAiError(429, "insufficient_quota"),
      );
      await expect(callModel(request, deps)).rejects.toMatchObject({
        code: "provider_error",
      });
      fetchMock.mockClear();
      fetchMock.mockImplementation(async () => claudeOk());
      const result = await callModel(request, deps);
      expect(result.provider).toBe("anthropic");
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });
  });

  describe("providers skipped after invalid output", () => {
    it("leaves skipped providers out and marks the next one as a fallback", async () => {
      process.env.ANTHROPIC_API_KEY = "a";
      process.env.OPENAI_API_KEY = "o";
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(openAiOk());

      const result = await callModel(
        { ...request, skipProviders: ["anthropic"] },
        deps,
      );

      expect(result).toMatchObject({ provider: "openai", fallbackUsed: true });
      expect(fetchMock.mock.calls.map(hostOf)).toEqual(["api.openai.com"]);
    });

    it("throws invalid_output when every configured provider is skipped", async () => {
      process.env.ANTHROPIC_API_KEY = "a";
      const { fetchMock, deps } = setup();
      await expect(
        callModel({ ...request, skipProviders: ["anthropic"] }, deps),
      ).rejects.toMatchObject({ code: "invalid_output" });
      expect(fetchMock).not.toHaveBeenCalled();
    });
  });

  describe("total deadline", () => {
    it("stops failing over once the feature deadline is spent", async () => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        OPENAI_API_KEY: "o",
        GEMINI_API_KEY: "g",
      });
      const { fetchMock, deps, now } = setup();
      // Each paid provider hangs for its full 30s timeout, then errors.
      fetchMock.mockImplementation(async () => {
        now.value += 30_000;
        throw new Error("timeout");
      });

      await expect(
        callModel({ ...request, deadlineMs: 55_000 }, deps),
      ).rejects.toMatchObject({ code: "timeout" });

      expect(fetchMock.mock.calls.map(hostOf)).toEqual([
        "api.anthropic.com",
        "api.openai.com",
      ]);
    });

    it("hands each attempt only the time that is left", async () => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        GEMINI_API_KEY: "g",
      });
      const timeouts: number[] = [];
      const spy = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
        timeouts.push(ms);
        return new AbortController().signal;
      });
      const { fetchMock, deps, now } = setup();
      fetchMock.mockImplementation(async (url: string) => {
        if (String(url).includes("anthropic")) {
          now.value += 40_000;
          return anthropicError(500, "api_error");
        }
        return geminiOk();
      });

      await callModel({ ...request, deadlineMs: 55_000 }, deps);
      spy.mockRestore();

      expect(timeouts).toEqual([30_000, 15_000]);
    });

    it("keeps a slot for each later provider when earlier ones hang", async () => {
      Object.assign(process.env, {
        ANTHROPIC_API_KEY: "a",
        OPENAI_API_KEY: "o",
        GEMINI_API_KEY: "g",
      });
      vi.useFakeTimers();
      const timeouts: number[] = [];
      const timeoutSpy = vi
        .spyOn(AbortSignal, "timeout")
        .mockImplementation((ms) => {
          timeouts.push(ms);
          const controller = new AbortController();
          setTimeout(() => controller.abort(), ms);
          return controller.signal;
        });
      const fetchMock = vi.fn(
        (url: string, init: { signal: AbortSignal }) =>
          new Promise((resolve, reject) => {
            if (String(url).includes("generativelanguage")) {
              resolve(geminiOk());
              return;
            }
            init.signal.addEventListener("abort", () =>
              reject(new Error("aborted")),
            );
          }),
      );
      const deps: TransportDeps = {
        fetch: fetchMock as unknown as typeof fetch,
        sleep: async () => {},
        now: () => Date.now(),
        random: () => 0,
      };

      try {
        const pending = callModel(
          {
            ...request,
            route: { ...route, timeoutMs: 45_000 },
            deadlineMs: 55_000,
          },
          deps,
        );
        await vi.advanceTimersByTimeAsync(60_000);
        const result = await pending;

        expect(result).toMatchObject({ provider: "gemini" });
        expect(fetchMock.mock.calls.map((call) => hostOf(call))).toEqual([
          "api.anthropic.com",
          "api.openai.com",
          "generativelanguage.googleapis.com",
        ]);
        // Claude stops 12 s early, OpenAI 6 s early, so Gemini still gets 6 s.
        expect(timeouts).toEqual([43_000, 6_000, 6_000]);
      } finally {
        timeoutSpy.mockRestore();
        vi.useRealTimers();
      }
    });
  });
});
