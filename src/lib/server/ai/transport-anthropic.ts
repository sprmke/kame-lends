/**
 * Anthropic Messages API request and reply shapes. HTTP, hosts, retries and
 * failover stay in `transport.ts`.
 */
import { AttemptError } from "./attempt-error";
import { toStrictJsonSchema } from "./json-schema";
import type { HttpCall, TransportRequest } from "./transport";

const ANTHROPIC_VERSION = "2023-06-01";

/**
 * Claude Sonnet 5.5 thinks by default and rejects a non-default `temperature`
 * or a forced tool choice, so output is shaped with `output_config.format` and
 * thinking is kept light with `effort: "low"`. Thinking tokens count against
 * `max_tokens`, hence the headroom over the route's visible-output budget.
 */
export function anthropicCall(
  url: string,
  key: string,
  model: string,
  request: TransportRequest,
): HttpCall {
  return {
    url,
    headers: { "x-api-key": key, "anthropic-version": ANTHROPIC_VERSION },
    body: JSON.stringify({
      model,
      max_tokens: request.route.maxOutputTokens * 2,
      system: request.system,
      messages: [
        {
          role: "user",
          content: request.parts.map((part) =>
            part.type === "text"
              ? { type: "text", text: part.text }
              : {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: part.mimeType,
                    data: part.base64,
                  },
                },
          ),
        },
      ],
      output_config: {
        effort: "low",
        ...(request.responseSchema
          ? {
              format: {
                type: "json_schema",
                schema: toStrictJsonSchema(request.responseSchema),
              },
            }
          : {}),
      },
    }),
  };
}

export function parseAnthropicReply(body: unknown) {
  const typed = body as {
    content?: Array<{ type?: string; text?: unknown }>;
    usage?: { input_tokens?: unknown; output_tokens?: unknown };
  } | null;
  const text = (typed?.content ?? [])
    .filter((block) => block.type === "text" && typeof block.text === "string")
    .map((block) => block.text as string)
    .join("")
    .trim();
  if (!text) throw new AttemptError("empty");
  return {
    text,
    usage: {
      inputTokens: toCount(typed?.usage?.input_tokens),
      outputTokens: toCount(typed?.usage?.output_tokens),
    },
  };
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
