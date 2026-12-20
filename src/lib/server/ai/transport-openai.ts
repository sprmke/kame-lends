/**
 * OpenAI Chat Completions request and reply shapes (Groq speaks the same
 * reply format). HTTP, hosts, retries and failover stay in `transport.ts`.
 */
import { AttemptError } from "./attempt-error";
import { toStrictJsonSchema } from "./json-schema";
import type { AiPart, HttpCall, TransportRequest } from "./transport";

export function chatContent(parts: AiPart[]) {
  return parts.map((part) =>
    part.type === "text"
      ? { type: "text", text: part.text }
      : {
          type: "image_url",
          image_url: { url: `data:${part.mimeType};base64,${part.base64}` },
        },
  );
}

/**
 * GPT-5 models are reasoning models: they take `max_completion_tokens`, ignore
 * a custom `temperature`, and spend completion tokens on thinking, so effort is
 * kept low and the budget has headroom.
 */
export function openAiCall(
  url: string,
  key: string,
  model: string,
  request: TransportRequest,
): HttpCall {
  return {
    url,
    headers: { Authorization: `Bearer ${key}` },
    body: JSON.stringify({
      model,
      max_completion_tokens: request.route.maxOutputTokens * 2,
      reasoning_effort: "low",
      response_format: request.responseSchema
        ? {
            type: "json_schema",
            json_schema: {
              name: "structured_output",
              strict: true,
              schema: toStrictJsonSchema(request.responseSchema),
            },
          }
        : { type: "json_object" },
      messages: [
        { role: "system", content: request.system },
        { role: "user", content: chatContent(request.parts) },
      ],
    }),
  };
}

export function parseChatReply(body: unknown) {
  const typed = body as {
    choices?: Array<{ message?: { content?: unknown } }>;
    usage?: { prompt_tokens?: unknown; completion_tokens?: unknown };
  } | null;
  const content = typed?.choices?.[0]?.message?.content;
  if (typeof content !== "string" || !content.trim()) {
    throw new AttemptError("empty");
  }
  return {
    text: content.trim(),
    usage: {
      inputTokens: toCount(typed?.usage?.prompt_tokens),
      outputTokens: toCount(typed?.usage?.completion_tokens),
    },
  };
}

function toCount(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : 0;
}
