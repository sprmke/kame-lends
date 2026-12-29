/**
 * Provider-neutral shape of the assistant's tool loop. The loop speaks only
 * this; `tool-anthropic.ts`, `tool-openai.ts` and the Gemini mapping turn it
 * into each provider's wire format and back.
 */
import type { AiFeatureRoute } from "./features";

export type ChatPart =
  | { type: "text"; text: string }
  | { type: "image"; mimeType: string; base64: string }
  | {
      type: "tool_call";
      id: string;
      name: string;
      args: Record<string, unknown>;
      /** The model sent arguments that were not a JSON object; `args` is `{}` and the tool must not run. */
      argsInvalid?: boolean;
    }
  | {
      type: "tool_result";
      id: string;
      name: string;
      response: Record<string, unknown>;
    };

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

/**
 * What the provider sent, kept to echo back untouched: Claude thinking blocks
 * and Gemini thought signatures are rejected when edited or dropped. Only the
 * provider that wrote it reads it; the others use `parts`.
 */
export type NativeReply =
  | { provider: "anthropic"; data: Array<Record<string, unknown>> }
  | { provider: "gemini"; data: GeminiPart[] };

export interface ChatMessage {
  role: "user" | "assistant";
  parts: ChatPart[];
  native?: NativeReply;
}

export interface ToolSpec {
  name: string;
  description: string;
  /** JSON Schema of the arguments (draft 7, as the registry builds it). */
  parameters: Record<string, unknown>;
}

/** What every tool adapter needs to build one request. */
export interface ToolRequest {
  route: AiFeatureRoute;
  system: string;
  messages: ChatMessage[];
  tools?: ToolSpec[];
  /** Visible-output budget; Claude and OpenAI get headroom for thinking on top. */
  maxOutputTokens?: number;
}

export interface ToolCall {
  id: string;
  name: string;
  args: Record<string, unknown>;
  argsInvalid?: boolean;
}

export interface ToolUsage {
  inputTokens: number;
  outputTokens: number;
}

/** One model reply: the assistant message to append, plus what the loop reads from it. */
export interface ToolTurn {
  message: ChatMessage;
  text: string;
  calls: ToolCall[];
  usage: ToolUsage;
  finishReason: string | null;
}

export type StreamDelta = { type: "text"; text: string };

/** Fed one parsed SSE payload at a time; returns text to show right away. */
export interface ToolStreamReader {
  push(event: unknown): StreamDelta | null;
  finish(): ToolTurn;
}

export function textOf(parts: ChatPart[]): string {
  return parts
    .flatMap((part) => (part.type === "text" ? [part.text] : []))
    .join("");
}

export function callsOf(parts: ChatPart[]): ToolCall[] {
  return parts.flatMap((part) =>
    part.type === "tool_call"
      ? [
          {
            id: part.id,
            name: part.name,
            args: part.args,
            ...(part.argsInvalid ? { argsInvalid: true } : {}),
          },
        ]
      : [],
  );
}

/** The arguments object, or `null` when the text is not a JSON object (cut off, broken or an array). */
export function parseArguments(raw: string): Record<string, unknown> | null {
  if (!raw.trim()) return {};
  try {
    const value: unknown = JSON.parse(raw);
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}
