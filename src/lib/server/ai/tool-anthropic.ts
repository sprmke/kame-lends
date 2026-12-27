/**
 * Claude Messages API tool loop: request body, reply and stream parsing for the
 * provider-neutral shape in `tool-messages.ts`. HTTP, hosts, retries and
 * failover stay in `transport.ts`.
 */
import { AttemptError, toNumber, type FailureKind } from "./attempt-error";
import { reasoningTokenBudget } from "./features";
import type { HttpCall } from "./transport";
import {
  callsOf,
  parseArguments,
  textOf,
  type ChatMessage,
  type ChatPart,
  type StreamDelta,
  type ToolRequest,
  type ToolStreamReader,
  type ToolTurn,
} from "./tool-messages";

const ANTHROPIC_VERSION = "2023-06-01";

type Block = Record<string, unknown>;

function userBlocks(parts: ChatPart[]): Block[] {
  const results: Block[] = [];
  const rest: Block[] = [];
  for (const part of parts) {
    if (part.type === "tool_result") {
      results.push({
        type: "tool_result",
        tool_use_id: part.id,
        content: JSON.stringify(part.response),
      });
    } else if (part.type === "text" && part.text.trim()) {
      rest.push({ type: "text", text: part.text });
    } else if (part.type === "image") {
      rest.push({
        type: "image",
        source: {
          type: "base64",
          media_type: part.mimeType,
          data: part.base64,
        },
      });
    }
  }
  // Claude requires every tool_result before any other block of the message.
  return [...results, ...rest];
}

function assistantBlocks(message: ChatMessage): Block[] {
  if (message.native?.provider === "anthropic") {
    return message.native.data.filter(
      (block) =>
        block.type !== "text" ||
        typeof block.text !== "string" ||
        block.text.trim(),
    );
  }
  return message.parts.flatMap((part): Block[] => {
    if (part.type === "text" && part.text.trim()) {
      return [{ type: "text", text: part.text }];
    }
    if (part.type === "tool_call") {
      return [
        { type: "tool_use", id: part.id, name: part.name, input: part.args },
      ];
    }
    return [];
  });
}

export function toAnthropicMessages(messages: ChatMessage[]) {
  return messages
    .map((message) => ({
      role: message.role,
      content:
        message.role === "assistant"
          ? assistantBlocks(message)
          : userBlocks(message.parts),
    }))
    .filter((message) => message.content.length > 0);
}

/**
 * Claude Sonnet 5.5 thinks by default and rejects a non-default `temperature`
 * or a forced tool choice, so neither is sent. Thinking tokens count against
 * `max_tokens`, hence the headroom over the visible-output budget.
 */
export function anthropicToolCall(
  url: string,
  key: string,
  model: string,
  request: ToolRequest,
  stream = false,
): HttpCall {
  const tools = request.tools ?? [];
  return {
    url,
    headers: { "x-api-key": key, "anthropic-version": ANTHROPIC_VERSION },
    body: JSON.stringify({
      model,
      max_tokens: reasoningTokenBudget(request.route, request.maxOutputTokens),
      system: request.system,
      messages: toAnthropicMessages(request.messages),
      ...(tools.length > 0
        ? {
            tools: tools.map((tool) => ({
              name: tool.name,
              description: tool.description,
              input_schema: tool.parameters,
            })),
          }
        : {}),
      output_config: { effort: "low" },
      ...(stream ? { stream: true } : {}),
    }),
  };
}

function usageOf(usage: unknown) {
  const typed = usage as {
    input_tokens?: unknown;
    output_tokens?: unknown;
  } | null;
  return {
    inputTokens: toNumber(typed?.input_tokens),
    outputTokens: toNumber(typed?.output_tokens),
  };
}

function turnFrom(
  blocks: Block[],
  usage: ToolTurn["usage"],
  finishReason: string | null,
  invalidInputs: ReadonlySet<string> = new Set(),
): ToolTurn {
  const parts: ChatPart[] = blocks.flatMap((block): ChatPart[] => {
    if (
      block.type === "text" &&
      typeof block.text === "string" &&
      block.text.trim()
    ) {
      return [{ type: "text", text: block.text }];
    }
    if (block.type === "tool_use" && typeof block.name === "string") {
      return [
        {
          type: "tool_call",
          id: String(block.id ?? ""),
          name: block.name,
          args: (block.input ?? {}) as Record<string, unknown>,
          ...(invalidInputs.has(String(block.id ?? ""))
            ? { argsInvalid: true }
            : {}),
        },
      ];
    }
    return [];
  });
  if (parts.length === 0) throw new AttemptError("empty", null, null, usage);
  return {
    message: {
      role: "assistant",
      parts,
      native: { provider: "anthropic", data: blocks },
    },
    text: textOf(parts).trim(),
    calls: callsOf(parts),
    usage,
    finishReason,
  };
}

export function parseAnthropicToolReply(body: unknown): ToolTurn {
  const typed = body as {
    content?: Block[];
    stop_reason?: unknown;
    usage?: unknown;
  } | null;
  return turnFrom(
    typed?.content ?? [],
    usageOf(typed?.usage),
    typeof typed?.stop_reason === "string" ? typed.stop_reason : null,
  );
}

function streamErrorKind(type: unknown): FailureKind {
  switch (type) {
    case "overloaded_error":
    case "api_error":
      return "server";
    case "rate_limit_error":
      return "rate_limited";
    case "authentication_error":
    case "permission_error":
      return "auth";
    default:
      return "bad_request";
  }
}

/** Rebuilds the reply from `content_block_*` events, keeping thinking blocks verbatim. */
export function anthropicToolStream(): ToolStreamReader {
  const blocks: Block[] = [];
  const partialJson = new Map<number, string>();
  const invalidInputs = new Set<string>();
  let usage = { inputTokens: 0, outputTokens: 0 };
  let finishReason: string | null = null;

  return {
    push(event): StreamDelta | null {
      const typed = event as {
        type?: string;
        index?: number;
        message?: { usage?: unknown };
        content_block?: Block;
        delta?: Block;
        usage?: unknown;
        error?: { type?: unknown };
      };
      switch (typed.type) {
        case "message_start":
          usage = usageOf(typed.message?.usage);
          return null;
        case "content_block_start":
          blocks[typed.index ?? blocks.length] = { ...typed.content_block };
          return null;
        case "content_block_delta": {
          const block = blocks[typed.index ?? -1];
          const delta = typed.delta;
          if (!block || !delta) return null;
          if (delta.type === "text_delta" && typeof delta.text === "string") {
            block.text = `${String(block.text ?? "")}${delta.text}`;
            return { type: "text", text: delta.text };
          }
          if (
            delta.type === "input_json_delta" &&
            typeof delta.partial_json === "string"
          ) {
            const index = typed.index ?? 0;
            partialJson.set(
              index,
              `${partialJson.get(index) ?? ""}${delta.partial_json}`,
            );
          } else if (
            delta.type === "thinking_delta" &&
            typeof delta.thinking === "string"
          ) {
            block.thinking = `${String(block.thinking ?? "")}${delta.thinking}`;
          } else if (
            delta.type === "signature_delta" &&
            typeof delta.signature === "string"
          ) {
            block.signature = delta.signature;
          }
          return null;
        }
        case "message_delta": {
          const delta = typed.delta as { stop_reason?: unknown } | undefined;
          if (typeof delta?.stop_reason === "string") {
            finishReason = delta.stop_reason;
          }
          const next = usageOf(typed.usage);
          usage = {
            inputTokens: next.inputTokens || usage.inputTokens,
            outputTokens: next.outputTokens || usage.outputTokens,
          };
          return null;
        }
        case "error":
          throw new AttemptError(streamErrorKind(typed.error?.type));
        default:
          return null;
      }
    },
    finish() {
      for (const [index, json] of partialJson) {
        const block = blocks[index];
        if (block?.type !== "tool_use") continue;
        const input = parseArguments(json);
        block.input = input ?? {};
        if (input === null) invalidInputs.add(String(block.id ?? ""));
      }
      return turnFrom(
        blocks.filter(Boolean),
        usage,
        finishReason,
        invalidInputs,
      );
    },
  };
}
