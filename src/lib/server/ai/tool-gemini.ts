/**
 * Gemini `generateContent` tool loop: maps the provider-neutral messages in
 * `tool-messages.ts` to Gemini contents and back. HTTP, hosts, key rotation and
 * failover stay in `transport.ts`.
 */
import { AttemptError, toNumber } from "./attempt-error";
import type { HttpCall } from "./transport";
import {
  callsOf,
  textOf,
  type ChatMessage,
  type ChatPart,
  type StreamDelta,
  type ToolRequest,
  type ToolStreamReader,
  type ToolTurn,
} from "./tool-messages";

/**
 * A Gemini content part. Field names mirror the REST shape so parts can be
 * echoed back to the model untouched (including `thoughtSignature`, which must
 * not be edited between tool rounds).
 */
export interface GeminiPart {
  text?: string;
  thought?: boolean;
  inlineData?: { mimeType: string; data: string };
  functionCall?: {
    id?: string;
    name: string;
    args?: Record<string, unknown>;
  };
  functionResponse?: {
    id?: string;
    name: string;
    response: Record<string, unknown>;
  };
  thoughtSignature?: string;
}

export interface GeminiContent {
  role: "user" | "model";
  parts: GeminiPart[];
}

/** Call ids Gemini did not send; they are never echoed back to Gemini. */
const GEMINI_ID_PREFIX = "gemini-";

/**
 * Gemini 3 rejects a function call that carries no thought signature. A call
 * another provider wrote has none, so it is sent with Google's documented
 * bypass value.
 */
const SKIP_SIGNATURE = "skip_thought_signature_validator";

function realId(id: string): { id: string } | Record<string, never> {
  return id.startsWith(GEMINI_ID_PREFIX) ? {} : { id };
}

function geminiParts(part: ChatPart): GeminiPart[] {
  switch (part.type) {
    case "text":
      return part.text.trim() ? [{ text: part.text }] : [];
    case "image":
      return [{ inlineData: { mimeType: part.mimeType, data: part.base64 } }];
    case "tool_call":
      return [
        {
          functionCall: {
            ...realId(part.id),
            name: part.name,
            args: part.args,
          },
          thoughtSignature: SKIP_SIGNATURE,
        },
      ];
    case "tool_result":
      return [
        {
          functionResponse: {
            ...realId(part.id),
            name: part.name,
            response: part.response,
          },
        },
      ];
  }
}

function pickWireFields(part: GeminiPart): GeminiPart {
  const next: GeminiPart = {};
  if (part.text !== undefined) next.text = part.text;
  if (part.thought === true) next.thought = true;
  if (part.inlineData) next.inlineData = part.inlineData;
  if (part.functionCall) next.functionCall = part.functionCall;
  if (part.functionResponse) next.functionResponse = part.functionResponse;
  if (part.thoughtSignature) next.thoughtSignature = part.thoughtSignature;
  return next;
}

export function toGeminiContents(messages: ChatMessage[]): GeminiContent[] {
  return messages.map((message) => ({
    role: message.role === "assistant" ? "model" : "user",
    parts:
      message.native?.provider === "gemini"
        ? (message.native.data as GeminiPart[]).map(pickWireFields)
        : message.parts.flatMap(geminiParts),
  }));
}

export function geminiToolCall(
  url: string,
  key: string,
  request: ToolRequest,
  thinkingConfig: Record<string, unknown>,
): HttpCall {
  const tools = request.tools ?? [];
  return {
    url,
    headers: { "x-goog-api-key": key },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: request.system }] },
      contents: toGeminiContents(request.messages),
      ...(tools.length > 0
        ? {
            tools: [{ functionDeclarations: tools }],
            toolConfig: { functionCallingConfig: { mode: "AUTO" } },
          }
        : {}),
      generationConfig: {
        temperature: request.route.temperature,
        maxOutputTokens:
          request.maxOutputTokens ?? request.route.maxOutputTokens,
        thinkingConfig,
      },
    }),
  };
}

function usageOf(meta: Record<string, unknown> | undefined) {
  return {
    inputTokens: toNumber(meta?.promptTokenCount),
    outputTokens:
      toNumber(meta?.candidatesTokenCount) + toNumber(meta?.thoughtsTokenCount),
  };
}

function turnFrom(
  native: GeminiPart[],
  usage: ToolTurn["usage"],
  finishReason: string | null,
): ToolTurn {
  const parts: ChatPart[] = native.flatMap((part): ChatPart[] => {
    if (part.functionCall) {
      return [
        {
          type: "tool_call",
          id:
            part.functionCall.id ??
            `${GEMINI_ID_PREFIX}${crypto.randomUUID().slice(0, 8)}`,
          name: part.functionCall.name,
          args: part.functionCall.args ?? {},
        },
      ];
    }
    return part.thought !== true && typeof part.text === "string"
      ? [{ type: "text", text: part.text }]
      : [];
  });
  if (native.length === 0) throw new AttemptError("empty", null, null, usage);
  return {
    message: {
      role: "assistant",
      parts,
      native: { provider: "gemini", data: native },
    },
    text: textOf(parts).trim(),
    calls: callsOf(parts),
    usage,
    finishReason,
  };
}

interface Candidate {
  content?: { parts?: GeminiPart[] };
  finishReason?: string;
}

export function parseGeminiToolReply(body: unknown): ToolTurn {
  const typed = body as {
    candidates?: Candidate[];
    usageMetadata?: Record<string, unknown>;
  } | null;
  const candidate = typed?.candidates?.[0];
  return turnFrom(
    candidate?.content?.parts ?? [],
    usageOf(typed?.usageMetadata),
    candidate?.finishReason ?? null,
  );
}

/** Each SSE payload is a partial `generateContent` reply; usage grows, so keep the largest. */
export function geminiToolStream(): ToolStreamReader {
  const native: GeminiPart[] = [];
  let usage = { inputTokens: 0, outputTokens: 0 };
  let finishReason: string | null = null;

  return {
    push(event): StreamDelta | null {
      const body = event as {
        candidates?: Candidate[];
        usageMetadata?: Record<string, unknown>;
      };
      const next = usageOf(body.usageMetadata);
      usage = {
        inputTokens: Math.max(usage.inputTokens, next.inputTokens),
        outputTokens: Math.max(usage.outputTokens, next.outputTokens),
      };
      const candidate = body.candidates?.[0];
      finishReason = candidate?.finishReason ?? finishReason;
      let text = "";
      for (const part of candidate?.content?.parts ?? []) {
        native.push(part);
        if (part.thought !== true && typeof part.text === "string") {
          text += part.text;
        }
      }
      return text ? { type: "text", text } : null;
    },
    finish: () => turnFrom(native, usage, finishReason),
  };
}
