import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("$lib/server/read-env", () => ({
  readEnv: (name: string) => process.env[name],
}));

import {
  getAiStatus,
  getConfiguredProviders,
  isAssistantConfigured,
  getAssistantLimits,
  getAssistantRollout,
  getDailyCallLimit,
  getDisabledFeatures,
  getDisabledTools,
  getGeminiApiKeys,
  isAssistantRolloutAllowed,
  isAiKillSwitchOn,
} from "./config";

const MANAGED = [
  "GEMINI_API_KEY",
  "GEMINI_API_KEYS",
  "GROQ_API_KEY",
  "ANTHROPIC_API_KEY",
  "OPENAI_API_KEY",
  "AI_ENABLED",
  "AI_DISABLED_FEATURES",
  "AI_DISABLED_TOOLS",
  "AI_DAILY_CALLS_PER_USER",
  "AI_ASSISTANT_ROLLOUT",
  "AI_ASSISTANT_PROVIDER_ORDER",
  "AI_ASSISTANT_DAILY_TURNS_PER_USER",
  "AI_DAILY_COST_USD_PER_USER",
  "AI_ASSISTANT_TURN_TOKEN_CEILING",
  "AI_ASSISTANT_RETENTION_DAYS",
  "AI_ASSISTANT_MAX_ROUNDS",
  "AI_ASSISTANT_MAX_TOOLS_PER_ROUND",
  "AI_ASSISTANT_DEADLINE_MS",
  "AI_ASSISTANT_MAX_OUTPUT_CHARS",
];

const saved: Record<string, string | undefined> = {};

beforeEach(() => {
  for (const key of MANAGED) {
    saved[key] = process.env[key];
    delete process.env[key];
  }
});

afterEach(() => {
  for (const key of MANAGED) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
});

describe("AI status and kill switches", () => {
  it("reports both features off without keys", () => {
    expect(getAiStatus("admin")).toMatchObject({
      enabled: false,
      reason: "not_configured",
      features: { receipt_extraction: false, assistant_chat: false },
    });
  });

  it("gates the assistant to admins under owner rollout", () => {
    process.env.GEMINI_API_KEY = "key";
    expect(getAiStatus("admin").features).toMatchObject({
      receipt_extraction: true,
      assistant_chat: true,
    });
    expect(getAiStatus("investor").features).toMatchObject({
      receipt_extraction: true,
      assistant_chat: false,
    });
    expect(getAssistantRollout()).toBe("owner");
    expect(isAssistantRolloutAllowed("admin")).toBe(true);
    expect(isAssistantRolloutAllowed("investor")).toBe(false);
  });

  it("opens the assistant to everyone under all rollout", () => {
    process.env.GEMINI_API_KEY = "key";
    process.env.AI_ASSISTANT_ROLLOUT = "all";
    expect(getAiStatus(null).features.assistant_chat).toBe(true);
    expect(isAssistantRolloutAllowed(null)).toBe(true);
  });

  it("honours the global kill switch and per-feature disable list", () => {
    process.env.GEMINI_API_KEY = "key";
    process.env.AI_ENABLED = "false";
    process.env.AI_DISABLED_FEATURES = "assistant_chat, receipt_extraction";
    expect(isAiKillSwitchOn()).toBe(true);
    expect(getDisabledFeatures()).toEqual(
      new Set(["assistant_chat", "receipt_extraction"]),
    );
    const status = getAiStatus("admin");
    expect(status.enabled).toBe(false);
    expect(status.reason).toBe("disabled");
    expect(status.features.assistant_chat).toBe(false);
  });

  it("keeps the assistant off when only Groq is configured", () => {
    process.env.GROQ_API_KEY = "groq";
    const status = getAiStatus("admin");
    expect(status.enabled).toBe(true);
    expect(status.features.receipt_extraction).toBe(true);
    expect(status.features.assistant_chat).toBe(false);
  });

  it("parses the disabled tool list", () => {
    process.env.AI_DISABLED_TOOLS = "get_data_health, simulate_interest";
    expect(getDisabledTools()).toEqual(
      new Set(["get_data_health", "simulate_interest"]),
    );
  });
});

describe("configured providers", () => {
  const keyed = {
    ANTHROPIC_API_KEY: "a",
    OPENAI_API_KEY: "o",
    GEMINI_API_KEYS: "g1,g2",
    GROQ_API_KEY: "q",
  };

  it("has none with no keys", () => {
    expect(getConfiguredProviders()).toEqual([]);
  });

  it.each([
    [["GEMINI_API_KEYS"], ["gemini"]],
    [["ANTHROPIC_API_KEY"], ["anthropic"]],
    [
      ["OPENAI_API_KEY", "GROQ_API_KEY"],
      ["openai", "groq"],
    ],
    [
      ["ANTHROPIC_API_KEY", "OPENAI_API_KEY", "GEMINI_API_KEYS"],
      ["anthropic", "openai", "gemini"],
    ],
  ] as const)(
    "lists only providers whose key is set: %j",
    (names, expected) => {
      for (const name of names) {
        process.env[name] = keyed[name as keyof typeof keyed];
      }
      expect(getConfiguredProviders()).toEqual(expected);
    },
  );

  it("turns the assistant on with only a Claude, OpenAI or Gemini key", () => {
    process.env.ANTHROPIC_API_KEY = "a";
    expect(getAiStatus("admin")).toMatchObject({
      enabled: true,
      features: { receipt_extraction: true, assistant_chat: true },
    });
    delete process.env.ANTHROPIC_API_KEY;
    process.env.OPENAI_API_KEY = "o";
    expect(isAssistantConfigured()).toBe(true);
    delete process.env.OPENAI_API_KEY;
    process.env.GEMINI_API_KEY = "g";
    expect(isAssistantConfigured()).toBe(true);
  });

  it("counts only the providers the assistant chain order still lists", () => {
    process.env.ANTHROPIC_API_KEY = "a";
    expect(isAssistantConfigured()).toBe(true);
    process.env.AI_ASSISTANT_PROVIDER_ORDER = "gemini";
    expect(isAssistantConfigured()).toBe(false);
    process.env.GEMINI_API_KEY = "g";
    expect(isAssistantConfigured()).toBe(true);
  });

  it("keeps the assistant off with only a Groq key, which has no tool adapter", () => {
    process.env.GROQ_API_KEY = "q";
    expect(getAiStatus("admin")).toMatchObject({
      enabled: true,
      features: { receipt_extraction: true, assistant_chat: false },
    });
    expect(isAssistantConfigured()).toBe(false);
  });
});

describe("assistant limits", () => {
  it("uses safe defaults", () => {
    expect(getAssistantLimits()).toMatchObject({
      maxRounds: 6,
      maxToolsPerRound: 8,
      deadlineMs: 50_000,
      tokenCeiling: 60_000,
      dailyTurns: 60,
      dailyCostUsd: 1,
      retentionDays: 90,
    });
    expect(getDailyCallLimit()).toBe(300);
  });

  it("clamps invalid and negative values to defaults", () => {
    process.env.AI_ASSISTANT_MAX_ROUNDS = "0";
    process.env.AI_ASSISTANT_DEADLINE_MS = "-1";
    process.env.AI_DAILY_COST_USD_PER_USER = "-5";
    process.env.AI_DAILY_CALLS_PER_USER = "not-a-number";
    const limits = getAssistantLimits();
    expect(limits.maxRounds).toBe(6);
    expect(limits.deadlineMs).toBe(50_000);
    expect(limits.dailyCostUsd).toBe(1);
    expect(getDailyCallLimit()).toBe(300);
  });

  it("accepts explicit values, including zero for unlimited caps", () => {
    process.env.AI_ASSISTANT_MAX_ROUNDS = "3";
    process.env.AI_ASSISTANT_DAILY_TURNS_PER_USER = "0";
    process.env.AI_DAILY_COST_USD_PER_USER = "0";
    process.env.AI_DAILY_CALLS_PER_USER = "0";
    const limits = getAssistantLimits();
    expect(limits.maxRounds).toBe(3);
    expect(limits.dailyTurns).toBe(0);
    expect(limits.dailyCostUsd).toBe(0);
    expect(getDailyCallLimit()).toBe(0);
  });
});

describe("Gemini keys", () => {
  it("puts the paid key after the free pool", () => {
    process.env.GEMINI_API_KEYS = "free-a, free-b";
    process.env.GEMINI_API_KEY = "paid";
    expect(getGeminiApiKeys()).toEqual(["free-a", "free-b", "paid"]);
  });

  it("moves a paid key that is also in the pool to the end, once", () => {
    process.env.GEMINI_API_KEYS = "paid,free-a";
    process.env.GEMINI_API_KEY = "paid";
    expect(getGeminiApiKeys()).toEqual(["free-a", "paid"]);
  });

  it("uses either source alone", () => {
    process.env.GEMINI_API_KEY = "paid";
    expect(getGeminiApiKeys()).toEqual(["paid"]);
    delete process.env.GEMINI_API_KEY;
    process.env.GEMINI_API_KEYS = "free-a";
    expect(getGeminiApiKeys()).toEqual(["free-a"]);
  });
});
