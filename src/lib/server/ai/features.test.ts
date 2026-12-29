import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  AI_FEATURE_ROUTES,
  estimateCostUsd,
  modelFor,
  resolveFeatureRoute,
} from "./features";

describe("feature routes", () => {
  const original = { ...process.env };
  beforeEach(() => {
    for (const name of Object.keys(process.env)) {
      if (name.includes("_MODEL_OVERRIDE_")) delete process.env[name];
    }
  });
  afterEach(() => {
    process.env = { ...original };
  });

  it("orders receipts Claude, OpenAI, Gemini, Groq and the assistant Gemini, Claude, OpenAI", () => {
    expect(
      AI_FEATURE_ROUTES.receipt_extraction.chain.map((s) => s.provider),
    ).toEqual(["anthropic", "openai", "gemini", "groq"]);
    expect(
      AI_FEATURE_ROUTES.assistant_chat.chain.map((s) => s.provider),
    ).toEqual(["gemini", "anthropic", "openai"]);
    expect(AI_FEATURE_ROUTES.assistant_chat.chain.map((s) => s.model)).toEqual([
      "gemini-3.8-flash",
      "claude-sonnet-5-5",
      "gpt-5.4-mini",
    ]);
  });

  it("uses the default models when no override is set", () => {
    const receipts = resolveFeatureRoute("receipt_extraction");
    expect(modelFor(receipts, "anthropic")).toBe("claude-sonnet-5-5");
    expect(modelFor(receipts, "openai")).toBe("gpt-5.5");
  });

  it("applies a per-provider model override from env", () => {
    process.env.ANTHROPIC_MODEL_OVERRIDE_RECEIPT_EXTRACTION =
      "claude-haiku-5-5";
    process.env.GEMINI_MODEL_OVERRIDE_ASSISTANT_CHAT = "gemini-x";
    const receipts = resolveFeatureRoute("receipt_extraction");
    expect(modelFor(receipts, "anthropic")).toBe("claude-haiku-5-5");
    expect(modelFor(receipts, "openai")).toBe("gpt-5.5");
    expect(modelFor(resolveFeatureRoute("assistant_chat"), "gemini")).toBe(
      "gemini-x",
    );
  });

  it("reorders or trims the assistant chain from AI_ASSISTANT_PROVIDER_ORDER", () => {
    const providers = () =>
      resolveFeatureRoute("assistant_chat").chain.map((s) => s.provider);
    expect(providers()).toEqual(["gemini", "anthropic", "openai"]);

    process.env.AI_ASSISTANT_PROVIDER_ORDER = "anthropic, openai ,gemini";
    expect(providers()).toEqual(["anthropic", "openai", "gemini"]);

    process.env.AI_ASSISTANT_PROVIDER_ORDER = "gemini";
    expect(providers()).toEqual(["gemini"]);

    process.env.AI_ASSISTANT_PROVIDER_ORDER = "gemini,gemini,nope,groq";
    expect(providers()).toEqual(["gemini"]);
  });

  it("keeps the default order when the list names no provider of the chain", () => {
    process.env.AI_ASSISTANT_PROVIDER_ORDER = "nope, ,groq";
    expect(
      resolveFeatureRoute("assistant_chat").chain.map((s) => s.provider),
    ).toEqual(["gemini", "anthropic", "openai"]);
  });

  it("leaves receipt scans alone", () => {
    process.env.AI_ASSISTANT_PROVIDER_ORDER = "gemini";
    expect(
      resolveFeatureRoute("receipt_extraction").chain.map((s) => s.provider),
    ).toEqual(["anthropic", "openai", "gemini", "groq"]);
  });

  it("prices usage with the answering provider's step", () => {
    const route = AI_FEATURE_ROUTES.receipt_extraction;
    const usage = { inputTokens: 1_000_000, outputTokens: 1_000_000 };
    expect(estimateCostUsd(route, "anthropic", usage)).toBe(12);
    expect(estimateCostUsd(route, "openai", usage)).toBe(35);
    expect(estimateCostUsd(route, "gemini", usage)).toBe(2.8);
    expect(
      estimateCostUsd(AI_FEATURE_ROUTES.assistant_chat, "groq", usage),
    ).toBe(0);
  });
});
