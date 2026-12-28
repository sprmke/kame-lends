import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("$lib/server/read-env", () => ({
  readEnv: (name: string) => process.env[name]?.trim() || undefined,
}));
vi.mock("./usage", () => ({
  countRecentCalls: vi.fn(async () => 0),
  getDailyCostUsd: vi.fn(async () => 0),
  recordAiUsage: vi.fn(async () => {}),
}));
vi.mock("./cache", async () => {
  const actual = await vi.importActual<typeof import("./cache")>("./cache");
  return {
    buildCacheKey: actual.buildCacheKey,
    getCachedResult: vi.fn(async () => null),
    setCachedResult: vi.fn(async () => {}),
  };
});

import {
  assertFeatureEnabled,
  generateStructured,
  runAgentTurn,
  parseJsonReply,
  type GenerateStructuredOptions,
} from "./client";
import { AiGatewayError } from "./errors";
import { definePrompt } from "./prompt";
import { countRecentCalls, getDailyCostUsd, recordAiUsage } from "./usage";
import { getCachedResult, setCachedResult } from "./cache";
import {
  callModel as callModelOverHttp,
  type TransportResult,
} from "./transport";

const schema = z.object({ amount: z.number() });
const prompt = definePrompt<{ name: string }>({
  id: "test_prompt",
  version: "1",
  build: (ctx) => `Hello ${ctx.name}`,
});

function reply(
  text: string,
  provider: "anthropic" | "openai" | "gemini" | "groq" = "gemini",
) {
  return {
    text,
    provider,
    model: provider === "gemini" ? "gemini-2.5-flash" : provider,
    usage: { inputTokens: 1000, outputTokens: 100 },
    latencyMs: 10,
    fallbackUsed: provider !== "gemini",
  } satisfies TransportResult;
}

function options(
  extra: Partial<
    GenerateStructuredOptions<{ name: string }, { amount: number }>
  > = {},
): GenerateStructuredOptions<{ name: string }, { amount: number }> {
  return {
    feature: "receipt_extraction" as const,
    prompt,
    promptContext: { name: "Kame" },
    parts: [{ type: "text" as const, text: "input" }],
    schema,
    responseSchema: {},
    userId: "user-1",
    ...extra,
  };
}

describe("generateStructured", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "key";
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.OPENAI_API_KEY;
    delete process.env.GROQ_API_KEY;
    delete process.env.AI_ENABLED;
    delete process.env.AI_DISABLED_FEATURES;
    delete process.env.AI_DAILY_CALLS_PER_USER;
    delete process.env.AI_RESPONSE_CACHE_DISABLED;
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it("meters the provider that answered at that provider's price", async () => {
    const callModel = vi
      .fn()
      .mockResolvedValue(reply('{"amount": 5000}', "anthropic"));

    await generateStructured(options(), { callModel });

    // 1000 in x $2/M + 100 out x $10/M
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "anthropic",
        model: "anthropic",
        estCostUsd: 0.003,
        fallbackUsed: true,
      }),
    );
  });

  it("prices a repair call at the provider that answered it", async () => {
    const callModel = vi
      .fn()
      .mockResolvedValueOnce(reply("not json", "anthropic"))
      .mockResolvedValueOnce(reply('{"amount": 1}', "gemini"));

    await generateStructured(options(), { callModel });

    // Claude 1000 in + 100 out = $0.003, Gemini 1000 in + 100 out = $0.00055
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        provider: "gemini",
        inputTokens: 2000,
        outputTokens: 200,
        estCostUsd: 0.00355,
      }),
    );
  });

  it("meters tokens spent on empty replies, on success and on failure", async () => {
    const wasteThen = (result: unknown) =>
      vi.fn(
        async (
          request: Parameters<typeof import("./transport").callModel>[0],
        ) => {
          request.onWastedUsage?.("anthropic", {
            inputTokens: 1500,
            outputTokens: 700,
          });
          request.onWastedUsage?.("openai", {
            inputTokens: 1000,
            outputTokens: 100,
          });
          if (result instanceof Error) throw result;
          return result as TransportResult;
        },
      );

    await generateStructured(options(), {
      callModel: wasteThen(reply('{"amount": 1}', "gemini")),
    });
    // Claude 1500 in x $2/M + 700 out x $10/M = $0.01
    // OpenAI 1000 in x $5/M + 100 out x $30/M = $0.008
    // Gemini 1000 in + 100 out = $0.00055
    expect(recordAiUsage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: "success",
        inputTokens: 3500,
        outputTokens: 900,
        estCostUsd: expect.closeTo(0.01855, 6),
      }),
    );

    await expect(
      generateStructured(options(), {
        callModel: wasteThen(new AiGatewayError("provider_error")),
      }),
    ).rejects.toMatchObject({ code: "provider_error" });
    expect(recordAiUsage).toHaveBeenLastCalledWith(
      expect.objectContaining({
        status: "error",
        inputTokens: 2500,
        outputTokens: 800,
        estCostUsd: expect.closeTo(0.018, 6),
      }),
    );
  });

  it("validates JSON, meters usage, and caches the result", async () => {
    const callModel = vi.fn().mockResolvedValue(reply('{"amount": 5000}'));

    const result = await generateStructured(
      options({ cacheInput: ["image-hash"] }),
      { callModel },
    );

    expect(result).toMatchObject({
      data: { amount: 5000 },
      provider: "gemini",
      cacheHit: false,
    });
    expect(callModel.mock.calls[0][0].system).toBe("Hello Kame");
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "success",
        promptId: "test_prompt",
        promptVersion: "1",
        inputTokens: 1000,
        outputTokens: 100,
        estCostUsd: 0.00055,
        cacheHit: false,
      }),
    );
    expect(setCachedResult).toHaveBeenCalledWith(
      "user-1",
      expect.any(String),
      "receipt_extraction",
      { amount: 5000 },
    );
  });

  it("retries once with the validation issues, then succeeds", async () => {
    const callModel = vi
      .fn()
      .mockResolvedValueOnce(reply('{"amount": "lots"}'))
      .mockResolvedValueOnce(reply('{"amount": 10}'));

    const result = await generateStructured(options(), { callModel });

    expect(result.data).toEqual({ amount: 10 });
    expect(callModel).toHaveBeenCalledTimes(2);
    const repairParts = callModel.mock.calls[1][0].parts;
    expect(repairParts.at(-1).text).toContain("amount");
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({ inputTokens: 2000, outputTokens: 200 }),
    );
  });

  it("moves to the next provider when a reply is still invalid after the repair", async () => {
    process.env.ANTHROPIC_API_KEY = "ant-key";
    process.env.OPENAI_API_KEY = "oai-key";
    const truncated = '{"amount": 50';
    const claudeReply = {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        content: [{ type: "text", text: truncated }],
        usage: { input_tokens: 1000, output_tokens: 100 },
      }),
    };
    const openAiReply = {
      ok: true,
      status: 200,
      headers: new Headers(),
      json: async () => ({
        choices: [
          { message: { role: "assistant", content: '{"amount": 5000}' } },
        ],
        usage: { prompt_tokens: 1000, completion_tokens: 100 },
      }),
    };
    const fetchMock = vi.fn(async (url: string) =>
      String(url).includes("anthropic") ? claudeReply : openAiReply,
    );
    const transport = {
      fetch: fetchMock as unknown as typeof fetch,
      sleep: async () => {},
      now: () => Date.now(),
      random: () => 0,
    };
    const callModel = vi.fn(
      (request: Parameters<typeof callModelOverHttp>[0]) =>
        callModelOverHttp(request, transport),
    );

    const result = await generateStructured(options(), { callModel });

    expect(result).toMatchObject({
      data: { amount: 5000 },
      provider: "openai",
      fallbackUsed: true,
    });
    expect(fetchMock.mock.calls.map((call) => new URL(call[0]).host)).toEqual([
      "api.anthropic.com",
      "api.anthropic.com",
      "api.openai.com",
    ]);
    // The repair goes back to Claude only; the next round leaves Claude out.
    expect(callModel.mock.calls.map((call) => call[0].skipProviders)).toEqual([
      [],
      ["openai", "gemini", "groq"],
      ["anthropic"],
    ]);
    // Claude 2 x (1000 in, 100 out) = $0.006, OpenAI 1000 in + 100 out = $0.008
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "success",
        provider: "openai",
        inputTokens: 3000,
        outputTokens: 300,
        estCostUsd: expect.closeTo(0.014, 6),
      }),
    );
  });

  it("gives up with invalid_output once every provider returned invalid output", async () => {
    Object.assign(process.env, {
      ANTHROPIC_API_KEY: "a",
      OPENAI_API_KEY: "o",
      GROQ_API_KEY: "q",
    });
    const providers = ["anthropic", "openai", "gemini", "groq"] as const;
    const callModel = vi.fn(
      async (request: { skipProviders?: readonly string[] }) =>
        reply(
          "not json",
          providers.find((p) => !request.skipProviders?.includes(p)),
        ),
    );

    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({ code: "invalid_output" });
    // A first call and a repair for each of the four providers, then stop.
    expect(callModel).toHaveBeenCalledTimes(8);
  });

  it("keeps the validation issues when the only provider stays invalid", async () => {
    const callModel = vi.fn().mockResolvedValue(reply('{"amount": "lots"}'));

    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({
      code: "invalid_output",
      message: expect.stringContaining("amount"),
    });
    expect(callModel).toHaveBeenCalledTimes(2);
  });

  it("tries the next provider when the repair call itself fails", async () => {
    process.env.OPENAI_API_KEY = "o";
    const callModel = vi
      .fn()
      .mockResolvedValueOnce(reply("not json", "gemini"))
      .mockRejectedValueOnce(new AiGatewayError("timeout"))
      .mockResolvedValueOnce(reply('{"amount": 3}', "openai"));

    const result = await generateStructured(options(), { callModel });

    expect(result).toMatchObject({ data: { amount: 3 }, provider: "openai" });
    expect(callModel.mock.calls[2][0].skipProviders).toEqual(["gemini"]);
  });

  describe("one deadline for the whole call", () => {
    afterEach(() => {
      vi.useRealTimers();
    });

    function slowFirstAnswer(spentMs: number) {
      vi.useFakeTimers();
      vi.setSystemTime(new Date("2026-12-20T00:00:00Z"));
      return vi
        .fn()
        .mockImplementationOnce(async () => {
          vi.setSystemTime(Date.now() + spentMs);
          return reply("not json");
        })
        .mockResolvedValueOnce(reply('{"amount": 4}'));
    }

    it("hands the repair only the time that is left", async () => {
      const callModel = slowFirstAnswer(50_000);

      await generateStructured(options(), { callModel });

      expect(callModel.mock.calls[0][0].deadlineMs).toBe(55_000);
      expect(callModel.mock.calls[1][0].deadlineMs).toBe(5_000);
    });

    it("skips the repair when the first call used the whole budget", async () => {
      const callModel = slowFirstAnswer(54_500);

      await expect(
        generateStructured(options(), { callModel }),
      ).rejects.toMatchObject({ code: "invalid_output" });
      expect(callModel).toHaveBeenCalledTimes(1);
    });
  });

  it("throws invalid_output after the repair also fails and records the error", async () => {
    const callModel = vi.fn().mockResolvedValue(reply("not json"));

    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({ code: "invalid_output" });
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({
        status: "error",
        errorCode: "invalid_output",
      }),
    );
  });

  it("serves a valid cache hit without calling the model", async () => {
    vi.mocked(getCachedResult).mockResolvedValueOnce({ amount: 7 });
    const callModel = vi.fn();

    const result = await generateStructured(options({ cacheInput: ["hash"] }), {
      callModel,
    });

    expect(result).toMatchObject({ data: { amount: 7 }, cacheHit: true });
    expect(callModel).not.toHaveBeenCalled();
    expect(recordAiUsage).toHaveBeenCalledWith(
      expect.objectContaining({ cacheHit: true, estCostUsd: 0 }),
    );
  });

  it("respects the kill switch and per-feature disable", async () => {
    const callModel = vi.fn();
    process.env.AI_ENABLED = "false";
    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({ code: "disabled" });

    process.env.AI_ENABLED = "true";
    process.env.AI_DISABLED_FEATURES = "receipt_extraction";
    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({ code: "disabled" });
    expect(callModel).not.toHaveBeenCalled();
  });

  it("returns not_configured without keys", async () => {
    delete process.env.GEMINI_API_KEY;
    await expect(
      generateStructured(options(), { callModel: vi.fn() }),
    ).rejects.toMatchObject({ code: "not_configured" });
  });

  it("runs the assistant on a Claude or OpenAI key alone", () => {
    delete process.env.GEMINI_API_KEY;
    process.env.ANTHROPIC_API_KEY = "ant-key";

    expect(() => assertFeatureEnabled("assistant_chat")).not.toThrow();
    delete process.env.ANTHROPIC_API_KEY;
    process.env.OPENAI_API_KEY = "oai-key";
    expect(() => assertFeatureEnabled("assistant_chat")).not.toThrow();
  });

  it("does not run the assistant on a Groq key alone", async () => {
    delete process.env.GEMINI_API_KEY;
    process.env.GROQ_API_KEY = "groq-key";

    expect(() => assertFeatureEnabled("receipt_extraction")).not.toThrow();
    expect(() => assertFeatureEnabled("assistant_chat")).toThrowError(
      expect.objectContaining({ code: "not_configured" }),
    );
    await expect(
      runAgentTurn({} as Parameters<typeof runAgentTurn>[0]),
    ).rejects.toMatchObject({ code: "not_configured" });
  });

  it("enforces the daily per-user cap", async () => {
    process.env.AI_DAILY_CALLS_PER_USER = "3";
    vi.mocked(countRecentCalls).mockResolvedValueOnce(3);
    const callModel = vi.fn();

    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({ code: "quota_exceeded" });
    expect(callModel).not.toHaveBeenCalled();
  });
});

describe("generateStructured daily cost budget", () => {
  const original = { ...process.env };

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getDailyCostUsd).mockResolvedValue(0);
    for (const key of [
      "ANTHROPIC_API_KEY",
      "OPENAI_API_KEY",
      "GEMINI_API_KEY",
      "AI_ENABLED",
      "AI_DISABLED_FEATURES",
      "AI_RESPONSE_CACHE_DISABLED",
      "AI_DAILY_COST_USD_PER_USER",
    ]) {
      delete process.env[key];
    }
    process.env.ANTHROPIC_API_KEY = "ant-key";
    process.env.GEMINI_API_KEY = "key";
  });

  afterEach(() => {
    process.env = { ...original };
  });

  const okModel = () =>
    vi.fn().mockResolvedValue(reply('{"amount": 5}', "anthropic"));

  it.each([
    ["under", 0.99],
    ["well under", 0],
  ])("runs the scan when spend is %s the budget", async (_name, spent) => {
    vi.mocked(getDailyCostUsd).mockResolvedValueOnce(spent);
    const callModel = okModel();

    await expect(
      generateStructured(options(), { callModel }),
    ).resolves.toMatchObject({ data: { amount: 5 } });
    expect(getDailyCostUsd).toHaveBeenCalledWith(
      "user-1",
      "receipt_extraction",
    );
    expect(callModel).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["at", 1],
    ["over", 2.5],
  ])("blocks the scan when spend is %s the budget", async (_name, spent) => {
    vi.mocked(getDailyCostUsd).mockResolvedValueOnce(spent);
    const callModel = okModel();

    await expect(
      generateStructured(options(), { callModel }),
    ).rejects.toMatchObject({ code: "quota_exceeded" });
    expect(callModel).not.toHaveBeenCalled();
  });

  it("uses the configured budget", async () => {
    process.env.AI_DAILY_COST_USD_PER_USER = "5";
    vi.mocked(getDailyCostUsd).mockResolvedValueOnce(4);

    await expect(
      generateStructured(options(), { callModel: okModel() }),
    ).resolves.toMatchObject({ data: { amount: 5 } });
  });

  it("treats 0 as unlimited and skips the lookup", async () => {
    process.env.AI_DAILY_COST_USD_PER_USER = "0";

    await generateStructured(options(), { callModel: okModel() });

    expect(getDailyCostUsd).not.toHaveBeenCalled();
  });

  it("does not meter a chain with no paid provider", async () => {
    delete process.env.ANTHROPIC_API_KEY;
    vi.mocked(getDailyCostUsd).mockResolvedValue(99);

    await generateStructured(options(), {
      callModel: vi.fn().mockResolvedValue(reply('{"amount": 5}')),
    });

    expect(getDailyCostUsd).not.toHaveBeenCalled();
  });

  it("does not charge a cached scan", async () => {
    vi.mocked(getCachedResult).mockResolvedValueOnce({ amount: 7 });
    vi.mocked(getDailyCostUsd).mockResolvedValue(99);

    await expect(
      generateStructured(options({ cacheInput: ["img"] }), {
        callModel: vi.fn(),
      }),
    ).resolves.toMatchObject({ cacheHit: true });
    expect(getDailyCostUsd).not.toHaveBeenCalled();
  });
});

describe("parseJsonReply", () => {
  it("accepts plain and fenced JSON only", () => {
    expect(parseJsonReply('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonReply('```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(() => parseJsonReply('Sure! {"a":1}')).toThrow();
  });
});
