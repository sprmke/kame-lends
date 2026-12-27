import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/server/read-env", () => ({
  readEnv: (name: string) => process.env[name]?.trim() || undefined,
}));

import { AI_FEATURE_ROUTES, orderChain } from "./features";
import type { ChatMessage, StreamDelta } from "./tool-messages";
import {
  CREDIT_BREAKER_WINDOW_MS,
  callModelWithTools,
  resetKeyRotationForTests,
  streamModelWithTools,
  type ToolTransportRequest,
  type TransportDeps,
} from "./transport";

const defaultRoute = AI_FEATURE_ROUTES.assistant_chat;
/** The order a later eval may flip to: Claude, OpenAI, Gemini. */
const route = {
  ...defaultRoute,
  chain: orderChain(defaultRoute.chain, "anthropic,openai,gemini"),
};

const messages: ChatMessage[] = [
  { role: "user", parts: [{ type: "text", text: "Balance of loan 1?" }] },
];

function request(
  extra: Partial<ToolTransportRequest> = {},
): ToolTransportRequest {
  return {
    route,
    system: "sys",
    messages,
    tools: [
      {
        name: "get_loan",
        description: "One loan",
        parameters: { type: "object", properties: {} },
      },
    ],
    ...extra,
  };
}

/* Recorded reply shapes (trimmed) from each provider's API. */
const json = (body: unknown, status = 200) => ({
  ok: status < 400,
  status,
  headers: new Headers(),
  json: async () => body,
});

const claudeCall = () =>
  json({
    content: [
      { type: "thinking", thinking: "t", signature: "sig" },
      { type: "tool_use", id: "toolu_1", name: "get_loan", input: { id: 1 } },
    ],
    stop_reason: "tool_use",
    usage: { input_tokens: 100, output_tokens: 20 },
  });

const openAiAnswer = () =>
  json({
    choices: [
      { finish_reason: "stop", message: { role: "assistant", content: "Hi." } },
    ],
    usage: { prompt_tokens: 50, completion_tokens: 5 },
  });

const geminiAnswer = () =>
  json({
    candidates: [
      {
        content: { parts: [{ text: "From Gemini." }] },
        finishReason: "STOP",
      },
    ],
    usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 4 },
  });

const failure = (status: number, body: unknown = {}) => json(body, status);

function sse(events: unknown[], failAfter = false): Response {
  const encoder = new TextEncoder();
  let index = 0;
  return new Response(
    new ReadableStream<Uint8Array>({
      pull(controller) {
        if (index < events.length) {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(events[index])}\n\n`),
          );
          index += 1;
        } else if (failAfter) {
          controller.error(new Error("connection reset"));
        } else {
          controller.close();
        }
      },
    }),
    { status: 200 },
  );
}

const claudeTextEvents = [
  { type: "message_start", message: { usage: { input_tokens: 10 } } },
  {
    type: "content_block_start",
    index: 0,
    content_block: { type: "text", text: "" },
  },
  {
    type: "content_block_delta",
    index: 0,
    delta: { type: "text_delta", text: "Hello" },
  },
];

const hostOf = (call: unknown[]) => new URL(String(call[0])).host;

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

describe("assistant provider chain", () => {
  const original = { ...process.env };

  beforeEach(() => {
    resetKeyRotationForTests();
    for (const key of KEYS) delete process.env[key];
    Object.assign(process.env, {
      ANTHROPIC_API_KEY: "a",
      OPENAI_API_KEY: "o",
      GEMINI_API_KEY: "g",
    });
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it("answers from Gemini first with the default order, and Claude only when it fails", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).host === "generativelanguage.googleapis.com"
        ? failure(503)
        : claudeCall(),
    );

    const result = await callModelWithTools(
      request({ route: defaultRoute }),
      deps,
    );

    expect(result).toMatchObject({
      provider: "anthropic",
      fallbackUsed: true,
    });
    expect(
      fetchMock.mock.calls
        .map(hostOf)
        .filter((host, i, all) => all.indexOf(host) === i),
    ).toEqual(["generativelanguage.googleapis.com", "api.anthropic.com"]);
  });

  it("does not call Claude or OpenAI while Gemini answers", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockResolvedValue(geminiAnswer());

    const result = await callModelWithTools(
      request({ route: defaultRoute }),
      deps,
    );

    expect(result).toMatchObject({ provider: "gemini", fallbackUsed: false });
    expect(fetchMock.mock.calls.map(hostOf)).toEqual([
      "generativelanguage.googleapis.com",
    ]);
  });

  it("answers from Claude first", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockResolvedValue(claudeCall());

    const result = await callModelWithTools(request(), deps);

    expect(result).toMatchObject({
      provider: "anthropic",
      model: "claude-sonnet-5-5",
      fallbackUsed: false,
      calls: [{ id: "toolu_1", name: "get_loan", args: { id: 1 } }],
    });
    expect(fetchMock.mock.calls.map(hostOf)).toEqual(["api.anthropic.com"]);
  });

  it("moves to OpenAI, then Gemini, when each fails", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async (url: string) => {
      const host = new URL(url).host;
      if (host === "api.anthropic.com") return failure(529);
      if (host === "api.openai.com") return failure(429);
      return geminiAnswer();
    });

    const result = await callModelWithTools(request(), deps);

    expect(result).toMatchObject({
      provider: "gemini",
      fallbackUsed: true,
      text: "From Gemini.",
    });
    expect(
      fetchMock.mock.calls.map(hostOf).filter((host, i, all) => {
        return all.indexOf(host) === i;
      }),
    ).toEqual([
      "api.anthropic.com",
      "api.openai.com",
      "generativelanguage.googleapis.com",
    ]);
  });

  it("reports what an unusable Claude reply cost, then answers from OpenAI", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).host === "api.anthropic.com"
        ? json({
            content: [{ type: "thinking", thinking: "t", signature: "s" }],
            usage: { input_tokens: 300, output_tokens: 50 },
          })
        : openAiAnswer(),
    );
    const wasted: Array<[string, unknown]> = [];

    const result = await callModelWithTools(
      request({
        onWastedUsage: (provider, usage) => wasted.push([provider, usage]),
      }),
      deps,
    );

    expect(result.provider).toBe("openai");
    expect(wasted).toEqual([
      ["anthropic", { inputTokens: 300, outputTokens: 50 }],
    ]);
  });

  it.each([
    ["a thinking-only reply", [{ text: "hmm", thought: true }]],
    ["a blank text reply", [{ text: "  \n" }]],
  ])(
    "fails over from Gemini on %s and meters what it cost",
    async (_name, parts) => {
      const { fetchMock, deps } = setup();
      fetchMock.mockImplementation(async (url: string) =>
        new URL(url).host === "generativelanguage.googleapis.com"
          ? json({
              candidates: [{ content: { parts }, finishReason: "STOP" }],
              usageMetadata: {
                promptTokenCount: 200,
                candidatesTokenCount: 30,
              },
            })
          : claudeCall(),
      );
      const wasted: Array<[string, unknown]> = [];

      const result = await callModelWithTools(
        request({
          route: defaultRoute,
          onWastedUsage: (provider, usage) => wasted.push([provider, usage]),
        }),
        deps,
      );

      expect(result).toMatchObject({
        provider: "anthropic",
        fallbackUsed: true,
        failedProviders: ["gemini"],
      });
      expect(wasted).toEqual([
        ["gemini", { inputTokens: 200, outputTokens: 30 }],
      ]);
    },
  );

  it("starts at the preferred provider and still falls back to the rest", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).host === "api.openai.com" ? failure(500) : claudeCall(),
    );

    const result = await callModelWithTools(
      request({ preferProvider: "openai" }),
      deps,
    );

    expect(result).toMatchObject({
      provider: "anthropic",
      fallbackUsed: false,
    });
    expect(
      fetchMock.mock.calls
        .map(hostOf)
        .filter((h, i, all) => all.indexOf(h) === i),
    ).toEqual(["api.openai.com", "api.anthropic.com"]);
  });

  it("skips providers that already failed this turn and reports who failed", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async (url: string) => {
      const host = new URL(url).host;
      if (host === "api.openai.com") return failure(500);
      return geminiAnswer();
    });

    const result = await callModelWithTools(
      request({ preferProvider: "openai", avoidProviders: ["anthropic"] }),
      deps,
    );

    expect(result).toMatchObject({
      provider: "gemini",
      failedProviders: ["openai"],
    });
    expect(
      fetchMock.mock.calls
        .map(hostOf)
        .filter((h, i, all) => all.indexOf(h) === i),
    ).toEqual(["api.openai.com", "generativelanguage.googleapis.com"]);
  });

  it("still uses an avoided provider when it is the only one configured", async () => {
    const { fetchMock, deps } = setup();
    delete process.env.OPENAI_API_KEY;
    delete process.env.GEMINI_API_KEY;
    fetchMock.mockResolvedValue(claudeCall());

    const result = await callModelWithTools(
      request({ avoidProviders: ["anthropic"] }),
      deps,
    );

    expect(result.provider).toBe("anthropic");
  });

  it("skips a Claude that ran out of credits until its window passes", async () => {
    const { fetchMock, deps, now } = setup();
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).host === "api.anthropic.com"
        ? failure(400, {
            type: "error",
            error: {
              type: "invalid_request_error",
              message: "Your credit balance is too low",
            },
          })
        : openAiAnswer(),
    );

    await callModelWithTools(request(), deps);
    fetchMock.mockClear();
    await callModelWithTools(request(), deps);
    expect(fetchMock.mock.calls.map(hostOf)).toEqual(["api.openai.com"]);

    now.value = CREDIT_BREAKER_WINDOW_MS + 1;
    fetchMock.mockClear();
    await callModelWithTools(request(), deps);
    expect(fetchMock.mock.calls.map(hostOf)[0]).toBe("api.anthropic.com");
  });

  it("moves a Claude 404 (retired model) to OpenAI without retrying it", async () => {
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async (url: string) =>
      new URL(url).host === "api.anthropic.com"
        ? failure(404, { type: "error", error: { type: "not_found_error" } })
        : openAiAnswer(),
    );

    const result = await callModelWithTools(request(), deps);

    expect(result.provider).toBe("openai");
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("stops at a Gemini 400 and surfaces it", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    const { fetchMock, deps } = setup();
    fetchMock.mockResolvedValue(failure(400, { error: { message: "bad" } }));

    await expect(callModelWithTools(request(), deps)).rejects.toMatchObject({
      code: "provider_error",
      provider: "gemini",
      status: 400,
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("is not configured with no assistant key", async () => {
    for (const key of KEYS) delete process.env[key];
    process.env.GROQ_API_KEY = "q";
    const { deps } = setup();

    await expect(callModelWithTools(request(), deps)).rejects.toMatchObject({
      code: "not_configured",
    });
  });

  it("ends at once when the caller aborts, without trying the next provider", async () => {
    const controller = new AbortController();
    const { fetchMock, deps } = setup();
    fetchMock.mockImplementation(async () => {
      controller.abort();
      throw new DOMException("Aborted", "AbortError");
    });

    await expect(
      callModelWithTools(request({ signal: controller.signal }), deps),
    ).rejects.toMatchObject({ code: "aborted" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  describe("history written by another provider", () => {
    const crossed: ChatMessage[] = [
      messages[0],
      {
        role: "assistant",
        parts: [
          {
            type: "tool_call",
            id: "toolu_1",
            name: "get_loan",
            args: { id: 1 },
          },
        ],
        native: {
          provider: "anthropic",
          data: [
            { type: "thinking", thinking: "t", signature: "sig" },
            {
              type: "tool_use",
              id: "toolu_1",
              name: "get_loan",
              input: { id: 1 },
            },
          ],
        },
      },
      {
        role: "user",
        parts: [
          {
            type: "tool_result",
            id: "toolu_1",
            name: "get_loan",
            response: { ok: true },
          },
          {
            type: "tool_result",
            id: "gemini-abc",
            name: "get_loan",
            response: { ok: true },
          },
        ],
      },
    ];

    it("sends Gemini the call as plain parts with the signature bypass and no made-up ids", async () => {
      delete process.env.ANTHROPIC_API_KEY;
      delete process.env.OPENAI_API_KEY;
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(geminiAnswer());

      await callModelWithTools(request({ messages: crossed }), deps);

      const sent = JSON.parse(
        String((fetchMock.mock.calls[0][1] as RequestInit).body),
      ) as { contents: Array<{ role: string; parts: unknown[] }> };
      expect(sent.contents[1]).toEqual({
        role: "model",
        parts: [
          {
            functionCall: { id: "toolu_1", name: "get_loan", args: { id: 1 } },
            thoughtSignature: "skip_thought_signature_validator",
          },
        ],
      });
      expect(sent.contents[2].parts).toEqual([
        {
          functionResponse: {
            id: "toolu_1",
            name: "get_loan",
            response: { ok: true },
          },
        },
        { functionResponse: { name: "get_loan", response: { ok: true } } },
      ]);
    });

    it("echoes Gemini's own reply back to Claude as plain tool_use blocks", async () => {
      delete process.env.OPENAI_API_KEY;
      delete process.env.GEMINI_API_KEY;
      const geminiTurn: ChatMessage = {
        role: "assistant",
        parts: [
          { type: "tool_call", id: "gemini-1", name: "get_loan", args: {} },
        ],
        native: {
          provider: "gemini",
          data: [{ functionCall: { name: "get_loan" }, thoughtSignature: "s" }],
        },
      };
      const { fetchMock, deps } = setup();
      fetchMock.mockResolvedValue(claudeCall());

      await callModelWithTools(
        request({ messages: [messages[0], geminiTurn] }),
        deps,
      );

      const sent = JSON.parse(
        String((fetchMock.mock.calls[0][1] as RequestInit).body),
      ) as { messages: Array<{ content: unknown[] }> };
      expect(sent.messages[1].content).toEqual([
        { type: "tool_use", id: "gemini-1", name: "get_loan", input: {} },
      ]);
    });
  });

  describe("streaming", () => {
    function collect() {
      const deltas: StreamDelta[] = [];
      return {
        deltas,
        sink: { onDelta: (d: StreamDelta) => void deltas.push(d) },
      };
    }

    it("streams from Claude and rebuilds the reply", async () => {
      const { fetchMock, deps } = setup();
      const { deltas, sink } = collect();
      fetchMock.mockResolvedValue(
        sse([
          ...claudeTextEvents,
          {
            type: "message_delta",
            delta: { stop_reason: "end_turn" },
            usage: { output_tokens: 7 },
          },
        ]),
      );

      const result = await streamModelWithTools(request(), sink, deps);

      expect(deltas).toEqual([{ type: "text", text: "Hello" }]);
      expect(result).toMatchObject({
        provider: "anthropic",
        text: "Hello",
        usage: { inputTokens: 10, outputTokens: 7 },
      });
      const sent = JSON.parse(
        String((fetchMock.mock.calls[0][1] as RequestInit).body),
      );
      expect(sent.stream).toBe(true);
    });

    it("fails over to OpenAI when Claude refuses before any token", async () => {
      const { fetchMock, deps } = setup();
      const { deltas, sink } = collect();
      fetchMock.mockImplementation(async (url: string) =>
        new URL(url).host === "api.anthropic.com"
          ? failure(529)
          : sse([
              { choices: [{ delta: { content: "Hi" } }] },
              { choices: [{ delta: {}, finish_reason: "stop" }] },
            ]),
      );

      const result = await streamModelWithTools(request(), sink, deps);

      expect(result).toMatchObject({ provider: "openai", fallbackUsed: true });
      expect(deltas).toEqual([{ type: "text", text: "Hi" }]);
    });

    it("does not fail over once a token was streamed", async () => {
      const { fetchMock, deps } = setup();
      const { deltas, sink } = collect();
      fetchMock.mockImplementation(async () => sse(claudeTextEvents, true));

      await expect(
        streamModelWithTools(request(), sink, deps),
      ).rejects.toMatchObject({
        code: "provider_error",
        provider: "anthropic",
      });

      expect(deltas).toEqual([{ type: "text", text: "Hello" }]);
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    it("fails over when the stream breaks before any token", async () => {
      const { fetchMock, deps } = setup();
      const { sink } = collect();
      fetchMock.mockImplementation(async (url: string) =>
        new URL(url).host === "api.anthropic.com"
          ? sse([], true)
          : sse([{ choices: [{ delta: { content: "Hi" } }] }]),
      );

      const result = await streamModelWithTools(request(), sink, deps);

      expect(result.provider).toBe("openai");
    });
  });
});
