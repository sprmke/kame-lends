import { describe, expect, it } from "vitest";
import { z } from "zod";
import { AttemptError } from "./attempt-error";
import { AI_FEATURE_ROUTES } from "./features";
import { toolParameters } from "./agent/registry";
import {
  anthropicToolCall,
  anthropicToolStream,
  parseAnthropicToolReply,
  toAnthropicMessages,
} from "./tool-anthropic";
import type {
  ChatMessage,
  ToolRequest,
  ToolStreamReader,
} from "./tool-messages";
import {
  openAiToolCall,
  openAiToolStream,
  parseOpenAiToolReply,
} from "./tool-openai";

const route = AI_FEATURE_ROUTES.assistant_chat;

const thinking = {
  type: "thinking",
  thinking: "Look the loan up.",
  signature: "sig-abc",
};

const history: ChatMessage[] = [
  { role: "user", parts: [{ type: "text", text: "Balance of loan 7?" }] },
  {
    role: "assistant",
    parts: [
      { type: "text", text: "Checking." },
      { type: "tool_call", id: "call_1", name: "get_loan", args: { id: 7 } },
    ],
    native: {
      provider: "anthropic",
      data: [
        thinking,
        { type: "text", text: "Checking." },
        { type: "tool_use", id: "call_1", name: "get_loan", input: { id: 7 } },
      ],
    },
  },
  {
    role: "user",
    parts: [
      { type: "text", text: " " },
      {
        type: "tool_result",
        id: "call_1",
        name: "get_loan",
        response: { summary: "ok" },
      },
    ],
  },
];

function request(messages: ChatMessage[] = history): ToolRequest {
  return {
    route,
    system: "sys",
    messages,
    tools: [
      {
        name: "get_loan",
        description: "One loan",
        parameters: {
          type: "object",
          properties: { id: { type: "number" } },
        },
      },
    ],
  };
}

const body = (call: { body: string }) =>
  JSON.parse(call.body) as Record<string, unknown>;

function feed(reader: ToolStreamReader, events: unknown[]) {
  return events.flatMap((event) => {
    const delta = reader.push(event);
    return delta ? [delta] : [];
  });
}

describe("Claude tool adapter", () => {
  it("builds a Messages request without a forced tool choice or temperature", () => {
    const call = anthropicToolCall("u", "k", "claude-sonnet-5-5", request());
    const sent = body(call);

    expect(call.headers["x-api-key"]).toBe("k");
    expect(sent).not.toHaveProperty("temperature");
    expect(sent).not.toHaveProperty("tool_choice");
    expect(sent.max_tokens).toBe(route.maxOutputTokens * 2);
    expect(sent.output_config).toEqual({ effort: "low" });
    expect(sent.tools).toEqual([
      {
        name: "get_loan",
        description: "One loan",
        input_schema: {
          type: "object",
          properties: { id: { type: "number" } },
        },
      },
    ]);
  });

  it("echoes Claude's own blocks and puts tool results first", () => {
    const sent = body(anthropicToolCall("u", "k", "m", request())) as {
      messages: Array<{ role: string; content: unknown[] }>;
    };

    expect(sent.messages[1].content[0]).toEqual(thinking);
    expect(sent.messages[2].content).toEqual([
      {
        type: "tool_result",
        tool_use_id: "call_1",
        content: '{"summary":"ok"}',
      },
    ]);
  });

  it("rebuilds tool_use blocks for a reply another provider wrote", () => {
    const messages: ChatMessage[] = [
      history[0],
      { role: "assistant", parts: history[1].parts },
      history[2],
    ];
    const sent = body(anthropicToolCall("u", "k", "m", request(messages))) as {
      messages: Array<{ content: unknown[] }>;
    };

    expect(sent.messages[1].content).toEqual([
      { type: "text", text: "Checking." },
      { type: "tool_use", id: "call_1", name: "get_loan", input: { id: 7 } },
    ]);
  });

  it("parses a reply with thinking, text and a tool call", () => {
    const turn = parseAnthropicToolReply({
      content: [
        thinking,
        { type: "text", text: "Checking." },
        { type: "tool_use", id: "toolu_1", name: "get_loan", input: { id: 7 } },
      ],
      stop_reason: "tool_use",
      usage: { input_tokens: 120, output_tokens: 30 },
    });

    expect(turn.calls).toEqual([
      { id: "toolu_1", name: "get_loan", args: { id: 7 } },
    ]);
    expect(turn.text).toBe("Checking.");
    expect(turn.usage).toEqual({ inputTokens: 120, outputTokens: 30 });
    expect(turn.finishReason).toBe("tool_use");
    expect(turn.message.native?.provider).toBe("anthropic");
    expect(turn.message.native?.data).toContainEqual(thinking);
  });

  it("treats a reply with no text and no tool call as empty, keeping its usage", () => {
    expect(() =>
      parseAnthropicToolReply({
        content: [thinking],
        usage: { input_tokens: 9, output_tokens: 4 },
      }),
    ).toThrowError(
      expect.objectContaining({
        kind: "empty",
        usage: { inputTokens: 9, outputTokens: 4 },
      }),
    );
  });

  it("streams text deltas and rebuilds tool arguments and thinking", () => {
    const reader = anthropicToolStream();
    const deltas = feed(reader, [
      {
        type: "message_start",
        message: { usage: { input_tokens: 200, output_tokens: 1 } },
      },
      {
        type: "content_block_start",
        index: 0,
        content_block: { type: "thinking", thinking: "" },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "thinking_delta", thinking: "Hmm." },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "signature_delta", signature: "sig-1" },
      },
      { type: "content_block_stop", index: 0 },
      {
        type: "content_block_start",
        index: 1,
        content_block: { type: "text", text: "" },
      },
      {
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "Let me " },
      },
      {
        type: "content_block_delta",
        index: 1,
        delta: { type: "text_delta", text: "check." },
      },
      { type: "content_block_stop", index: 1 },
      {
        type: "content_block_start",
        index: 2,
        content_block: {
          type: "tool_use",
          id: "toolu_9",
          name: "get_loan",
          input: {},
        },
      },
      {
        type: "content_block_delta",
        index: 2,
        delta: { type: "input_json_delta", partial_json: '{"id"' },
      },
      {
        type: "content_block_delta",
        index: 2,
        delta: { type: "input_json_delta", partial_json: ": 7}" },
      },
      { type: "content_block_stop", index: 2 },
      {
        type: "message_delta",
        delta: { stop_reason: "tool_use" },
        usage: { output_tokens: 42 },
      },
      { type: "message_stop" },
      { type: "ping" },
    ]);
    const turn = reader.finish();

    expect(deltas).toEqual([
      { type: "text", text: "Let me " },
      { type: "text", text: "check." },
    ]);
    expect(turn.text).toBe("Let me check.");
    expect(turn.calls).toEqual([
      { id: "toolu_9", name: "get_loan", args: { id: 7 } },
    ]);
    expect(turn.usage).toEqual({ inputTokens: 200, outputTokens: 42 });
    expect(turn.finishReason).toBe("tool_use");
    expect(turn.message.native?.data).toContainEqual({
      type: "thinking",
      thinking: "Hmm.",
      signature: "sig-1",
    });
  });

  it("treats a whitespace-only text block as empty so the chain can move on", () => {
    expect(() =>
      parseAnthropicToolReply({
        content: [thinking, { type: "text", text: "  \n" }],
        usage: { input_tokens: 9, output_tokens: 4 },
      }),
    ).toThrowError(expect.objectContaining({ kind: "empty" }));
  });

  it("drops a user message that is only whitespace instead of sending empty content", () => {
    expect(
      toAnthropicMessages([
        { role: "user", parts: [{ type: "text", text: "  " }] },
        { role: "user", parts: [{ type: "text", text: "hi" }] },
      ]),
    ).toEqual([{ role: "user", content: [{ type: "text", text: "hi" }] }]);
  });

  it("does not retry a mid-stream request error", () => {
    expect(() =>
      anthropicToolStream().push({
        type: "error",
        error: { type: "invalid_request_error" },
      }),
    ).toThrowError(expect.objectContaining({ kind: "bad_request" }));
  });

  it("fails an overloaded stream so the chain can move on", () => {
    expect(() =>
      anthropicToolStream().push({
        type: "error",
        error: { type: "overloaded_error" },
      }),
    ).toThrowError(expect.objectContaining({ kind: "server" }));
  });
});

describe("broken tool arguments", () => {
  it("flags Claude tool input that was cut off mid-stream instead of running it with {}", () => {
    const reader = anthropicToolStream();
    feed(reader, [
      {
        type: "content_block_start",
        index: 0,
        content_block: {
          type: "tool_use",
          id: "toolu_x",
          name: "get_loan",
          input: {},
        },
      },
      {
        type: "content_block_delta",
        index: 0,
        delta: { type: "input_json_delta", partial_json: '{"id": 7, "ro' },
      },
    ]);

    const turn = reader.finish();

    expect(turn.calls).toEqual([
      { id: "toolu_x", name: "get_loan", args: {}, argsInvalid: true },
    ]);
  });

  it("flags OpenAI tool arguments that are not a JSON object", () => {
    const turn = parseOpenAiToolReply({
      choices: [
        {
          message: {
            tool_calls: [
              { id: "c1", function: { name: "get_loan", arguments: "{oops" } },
              { id: "c2", function: { name: "get_loan", arguments: "[1]" } },
              { id: "c3", function: { name: "get_loan", arguments: "" } },
            ],
          },
        },
      ],
    });

    expect(turn.calls).toEqual([
      { id: "c1", name: "get_loan", args: {}, argsInvalid: true },
      { id: "c2", name: "get_loan", args: {}, argsInvalid: true },
      { id: "c3", name: "get_loan", args: {} },
    ]);
  });

  it("drops an OpenAI tool call that has no name", () => {
    const turn = parseOpenAiToolReply({
      choices: [
        {
          message: {
            content: "Hi",
            tool_calls: [{ id: "c1", function: { arguments: "{}" } }],
          },
        },
      ],
    });
    expect(turn.calls).toEqual([]);
  });
});

describe("Claude stream errors", () => {
  it.each([
    ["rate_limit_error", "rate_limited"],
    ["authentication_error", "auth"],
    ["permission_error", "auth"],
    ["api_error", "server"],
    ["invalid_request_error", "bad_request"],
  ])("maps %s to %s", (type, kind) => {
    expect(() =>
      anthropicToolStream().push({ type: "error", error: { type } }),
    ).toThrowError(expect.objectContaining({ kind }));
  });

  it("does not echo a whitespace-only text block back to Claude", () => {
    const sent = body(
      anthropicToolCall("u", "k", "m", {
        route,
        system: "s",
        messages: [
          {
            role: "assistant",
            parts: [{ type: "text", text: "Hi" }],
            native: {
              provider: "anthropic",
              data: [
                { type: "text", text: "  " },
                { type: "text", text: "Hi" },
              ],
            },
          },
        ],
      }),
    ) as { messages: Array<{ content: unknown[] }> };

    expect(sent.messages[0].content).toEqual([{ type: "text", text: "Hi" }]);
  });
});

describe("OpenAI tool adapter", () => {
  const messages: ChatMessage[] = [
    history[0],
    { role: "assistant", parts: history[1].parts },
    history[2],
  ];

  it("keeps reasoning effort low when the request has no tools", () => {
    const sent = body(
      openAiToolCall("u", "k", "gpt-5.4-mini", {
        ...request(messages),
        tools: [],
      }),
    ) as Record<string, unknown>;

    expect(sent.reasoning_effort).toBe("low");
  });

  it("builds a chat request with function tools and no minimal reasoning", () => {
    const sent = body(
      openAiToolCall("u", "k", "gpt-5.4-mini", request(messages)),
    ) as Record<string, unknown>;

    expect(sent.reasoning_effort).toBe("none");
    expect(sent.max_completion_tokens).toBe(route.maxOutputTokens * 2);
    expect(sent).not.toHaveProperty("temperature");
    expect(sent).not.toHaveProperty("stream");
    expect(sent.tools).toEqual([
      {
        type: "function",
        function: {
          name: "get_loan",
          description: "One loan",
          parameters: {
            type: "object",
            properties: { id: { type: "number" } },
          },
        },
      },
    ]);
  });

  it("maps tool calls and results to assistant tool_calls and tool messages", () => {
    const sent = body(openAiToolCall("u", "k", "m", request(messages))) as {
      messages: Array<Record<string, unknown>>;
    };

    expect(sent.messages).toEqual([
      { role: "system", content: "sys" },
      {
        role: "user",
        content: [{ type: "text", text: "Balance of loan 7?" }],
      },
      {
        role: "assistant",
        content: "Checking.",
        tool_calls: [
          {
            id: "call_1",
            type: "function",
            function: { name: "get_loan", arguments: '{"id":7}' },
          },
        ],
      },
      { role: "tool", tool_call_id: "call_1", content: '{"summary":"ok"}' },
    ]);
  });

  it("asks for usage on a stream", () => {
    const sent = body(openAiToolCall("u", "k", "m", request(), true));
    expect(sent).toMatchObject({
      stream: true,
      stream_options: { include_usage: true },
    });
  });

  it("parses a reply with a tool call", () => {
    const turn = parseOpenAiToolReply({
      choices: [
        {
          finish_reason: "tool_calls",
          message: {
            role: "assistant",
            content: null,
            tool_calls: [
              {
                id: "call_a",
                type: "function",
                function: { name: "get_loan", arguments: '{"id": 7}' },
              },
            ],
          },
        },
      ],
      usage: { prompt_tokens: 80, completion_tokens: 12 },
    });

    expect(turn.calls).toEqual([
      { id: "call_a", name: "get_loan", args: { id: 7 } },
    ]);
    expect(turn.text).toBe("");
    expect(turn.usage).toEqual({ inputTokens: 80, outputTokens: 12 });
    expect(turn.finishReason).toBe("tool_calls");
  });

  it("falls back to empty arguments when the model sends broken JSON", () => {
    const turn = parseOpenAiToolReply({
      choices: [
        {
          message: {
            tool_calls: [
              { id: "c", function: { name: "get_loan", arguments: "{oops" } },
            ],
          },
        },
      ],
    });
    expect(turn.calls[0].args).toEqual({});
  });

  it("treats an empty reply as empty, keeping its usage", () => {
    expect(() =>
      parseOpenAiToolReply({
        choices: [{ message: { content: "  " } }],
        usage: { prompt_tokens: 5, completion_tokens: 2 },
      }),
    ).toThrowError(
      expect.objectContaining({
        kind: "empty",
        usage: { inputTokens: 5, outputTokens: 2 },
      }),
    );
  });

  it("streams text and assembles tool call arguments across chunks", () => {
    const reader = openAiToolStream();
    const deltas = feed(reader, [
      { choices: [{ delta: { role: "assistant", content: "" } }] },
      { choices: [{ delta: { content: "One " } }] },
      { choices: [{ delta: { content: "moment." } }] },
      {
        choices: [
          {
            delta: {
              tool_calls: [
                {
                  index: 0,
                  id: "call_s",
                  function: { name: "get_loan", arguments: "" },
                },
              ],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: '{"id"' } }],
            },
          },
        ],
      },
      {
        choices: [
          {
            delta: {
              tool_calls: [{ index: 0, function: { arguments: ":7}" } }],
            },
          },
        ],
      },
      { choices: [{ delta: {}, finish_reason: "tool_calls" }] },
      { choices: [], usage: { prompt_tokens: 90, completion_tokens: 15 } },
    ]);
    const turn = reader.finish();

    expect(deltas).toEqual([
      { type: "text", text: "One " },
      { type: "text", text: "moment." },
    ]);
    expect(turn.text).toBe("One moment.");
    expect(turn.calls).toEqual([
      { id: "call_s", name: "get_loan", args: { id: 7 } },
    ]);
    expect(turn.usage).toEqual({ inputTokens: 90, outputTokens: 15 });
    expect(turn.finishReason).toBe("tool_calls");
  });

  it("fails a stream that carries an error object", () => {
    expect(() =>
      openAiToolStream().push({ error: { message: "overloaded" } }),
    ).toThrowError(AttemptError);
  });
});

describe("tool parameter schemas for Claude and OpenAI", () => {
  it("keeps a nullable enum as anyOf with a null branch", () => {
    const parameters = toolParameters(
      z.object({ kind: z.enum(["loan", "debt"]).nullable() }),
    ) as {
      properties: { kind: Record<string, unknown> };
    };

    expect(parameters.properties.kind).toEqual({
      anyOf: [{ type: "string", enum: ["loan", "debt"] }, { type: "null" }],
    });
    expect(JSON.stringify(parameters)).not.toContain('"nullable"');
  });
});
