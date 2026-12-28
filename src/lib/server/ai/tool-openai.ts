/**
 * OpenAI Chat Completions tool loop: request body, reply and stream parsing for
 * the provider-neutral shape in `tool-messages.ts`. HTTP, hosts, retries and
 * failover stay in `transport.ts`.
 */
import { AttemptError, toNumber } from "./attempt-error";
import { reasoningTokenBudget } from "./features";
import { chatContent } from "./transport-openai";
import type { AiPart, HttpCall } from "./transport";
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

type Wire = Record<string, unknown>;

function userMessages(message: ChatMessage): Wire[] {
  const results: Wire[] = message.parts.flatMap((part) =>
    part.type === "tool_result"
      ? [
          {
            role: "tool",
            tool_call_id: part.id,
            content: JSON.stringify(part.response),
          },
        ]
      : [],
  );
  const content = chatContent(
    message.parts.flatMap((part): AiPart[] =>
      (part.type === "text" && part.text.trim()) || part.type === "image"
        ? [part]
        : [],
    ),
  );
  return content.length > 0 ? [...results, { role: "user", content }] : results;
}

function assistantMessage(message: ChatMessage): Wire {
  const text = textOf(message.parts);
  const calls = callsOf(message.parts);
  return {
    role: "assistant",
    content: text || null,
    ...(calls.length > 0
      ? {
          tool_calls: calls.map((call) => ({
            id: call.id,
            type: "function",
            function: { name: call.name, arguments: JSON.stringify(call.args) },
          })),
        }
      : {}),
  };
}

export function toOpenAiMessages(
  system: string,
  messages: ChatMessage[],
): Wire[] {
  return [
    { role: "system", content: system },
    ...messages.flatMap((message) =>
      message.role === "assistant"
        ? [assistantMessage(message)]
        : userMessages(message),
    ),
  ];
}

/**
 * GPT-5 models take `max_completion_tokens`, ignore a custom `temperature` and
 * spend completion tokens on thinking, so effort stays low and the budget has
 * headroom. Never `minimal`, which GPT-5.4 rejects, and with function tools
 * gpt-5.4-mini rejects every effort except `none` in Chat Completions.
 */
export function openAiToolCall(
  url: string,
  key: string,
  model: string,
  request: ToolRequest,
  stream = false,
): HttpCall {
  const tools = request.tools ?? [];
  return {
    url,
    headers: { Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      max_completion_tokens: reasoningTokenBudget(
        request.route,
        request.maxOutputTokens,
      ),
      reasoning_effort: tools.length > 0 ? "none" : "low",
      messages: toOpenAiMessages(request.system, request.messages),
      ...(tools.length > 0
        ? {
            tools: tools.map((tool) => ({
              type: "function",
              function: {
                name: tool.name,
                description: tool.description,
                parameters: tool.parameters,
              },
            })),
          }
        : {}),
      ...(stream
        ? { stream: true, stream_options: { include_usage: true } }
        : {}),
    }),
  };
}

function usageOf(usage: unknown) {
  const typed = usage as {
    prompt_tokens?: unknown;
    completion_tokens?: unknown;
  } | null;
  return {
    inputTokens: toNumber(typed?.prompt_tokens),
    outputTokens: toNumber(typed?.completion_tokens),
  };
}

function turnFrom(
  text: string,
  calls: Array<{ id: string; name: string; arguments: string }>,
  usage: ToolTurn["usage"],
  finishReason: string | null,
): ToolTurn {
  const parts: ChatPart[] = [
    ...(text.trim() ? [{ type: "text" as const, text }] : []),
    ...calls
      .filter((call) => call.name)
      .map((call) => {
        const args = parseArguments(call.arguments);
        return {
          type: "tool_call" as const,
          id: call.id,
          name: call.name,
          args: args ?? {},
          ...(args === null ? { argsInvalid: true } : {}),
        };
      }),
  ];
  if (parts.length === 0) throw new AttemptError("empty", null, null, usage);
  return {
    message: { role: "assistant", parts },
    text: text.trim(),
    calls: callsOf(parts),
    usage,
    finishReason,
  };
}

export function parseOpenAiToolReply(body: unknown): ToolTurn {
  const typed = body as {
    choices?: Array<{
      message?: {
        content?: unknown;
        tool_calls?: Array<{
          id?: unknown;
          function?: { name?: unknown; arguments?: unknown };
        }>;
      };
      finish_reason?: unknown;
    }>;
    usage?: unknown;
  } | null;
  const choice = typed?.choices?.[0];
  return turnFrom(
    typeof choice?.message?.content === "string" ? choice.message.content : "",
    (choice?.message?.tool_calls ?? []).map((call) => ({
      id: String(call.id ?? ""),
      name: String(call.function?.name ?? ""),
      arguments: String(call.function?.arguments ?? ""),
    })),
    usageOf(typed?.usage),
    typeof choice?.finish_reason === "string" ? choice.finish_reason : null,
  );
}

/** Rebuilds the reply from `chat.completion.chunk` deltas. */
export function openAiToolStream(): ToolStreamReader {
  let text = "";
  const calls: Array<{ id: string; name: string; arguments: string }> = [];
  let usage = { inputTokens: 0, outputTokens: 0 };
  let finishReason: string | null = null;

  return {
    push(event): StreamDelta | null {
      const chunk = event as {
        choices?: Array<{
          delta?: {
            content?: unknown;
            tool_calls?: Array<{
              index?: number;
              id?: string;
              function?: { name?: string; arguments?: string };
            }>;
          };
          finish_reason?: unknown;
        }>;
        usage?: unknown;
        error?: unknown;
      };
      if (chunk.error) throw new AttemptError("server");
      if (chunk.usage) usage = usageOf(chunk.usage);
      const choice = chunk.choices?.[0];
      if (typeof choice?.finish_reason === "string") {
        finishReason = choice.finish_reason;
      }
      for (const call of choice?.delta?.tool_calls ?? []) {
        const slot = (calls[call.index ?? 0] ??= {
          id: "",
          name: "",
          arguments: "",
        });
        slot.id = call.id ?? slot.id;
        slot.name += call.function?.name ?? "";
        slot.arguments += call.function?.arguments ?? "";
      }
      const content = choice?.delta?.content;
      if (typeof content === "string" && content.length > 0) {
        text += content;
        return { type: "text", text: content };
      }
      return null;
    },
    finish: () => turnFrom(text, calls.filter(Boolean), usage, finishReason),
  };
}
