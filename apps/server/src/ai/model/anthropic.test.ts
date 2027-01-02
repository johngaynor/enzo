import type { ChatEvent } from "@enzo/shared";
import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { TEST_NOW } from "../../testApp.ts";
import { answerQuestion } from "../chat.ts";
import { defineChatTool } from "../tools/tool.ts";
import { type AnthropicOptions, createAnthropicModel } from "./anthropic.ts";
import { createLocalModel } from "./local.ts";
import { type ChatModel, ModelError, type ModelPart, type ModelRequest } from "./model.ts";

// The shapes are the Messages API's. What they say is made up.
const KEY = "sk-ant-made-up-key";
const MODEL = "made-up-model";
const HELLO: ModelRequest = {
  instructions: "",
  conversation: [{ from: "john", text: "hello" }],
  tools: [],
};
const STAYS = new AbortController().signal;

type StreamEvent = { type: string } & Record<string, unknown>;

const USAGE = {
  input_tokens: 10,
  cache_creation_input_tokens: 200,
  cache_read_input_tokens: 3000,
  output_tokens: 1,
};

const start: StreamEvent = {
  type: "message_start",
  message: {
    id: "msg_made_up",
    type: "message",
    role: "assistant",
    model: MODEL,
    content: [],
    stop_reason: null,
    stop_sequence: null,
    stop_details: null,
    usage: USAGE,
  },
};

/** One content block: its start, each piece of it, and its stop. */
function block(index: number, content_block: object, ...deltas: object[]): StreamEvent[] {
  return [
    { type: "content_block_start", index, content_block },
    ...deltas.map((delta) => ({ type: "content_block_delta", index, delta })),
    { type: "content_block_stop", index },
  ];
}

const textBlock = (index: number, ...pieces: string[]) =>
  block(
    index,
    { type: "text", text: "", citations: null },
    ...pieces.map((text) => ({ type: "text_delta", text })),
  );

const thinkingBlock = (index: number, thinking: string, signature: string) =>
  block(
    index,
    { type: "thinking", thinking: "", signature: "" },
    { type: "thinking_delta", thinking },
    { type: "signature_delta", signature },
  );

const toolBlock = (index: number, id: string, name: string, ...json: string[]) =>
  block(
    index,
    { type: "tool_use", id, name, input: {}, caller: { type: "direct" } },
    ...json.map((partial_json) => ({ type: "input_json_delta", partial_json })),
  );

/** How a response ends. Its usage has only what the API fills in at the end. */
const stop = (stop_reason: string | null): StreamEvent[] => [
  {
    type: "message_delta",
    delta: { stop_reason, stop_sequence: null, stop_details: null, container: null },
    usage: {
      input_tokens: null,
      cache_creation_input_tokens: null,
      cache_read_input_tokens: null,
      output_tokens: 42,
    },
  },
  { type: "message_stop" },
];

const asText = (events: readonly StreamEvent[]) =>
  events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join("");

const streamed = (body: string | ReadableStream) =>
  new Response(body, { headers: { "content-type": "text/event-stream" } });

const failedWith = (status: number, type?: string) =>
  Response.json(type ? { type: "error", error: { type, message: "Made up." } } : {}, { status });

type MakeModel = (fetch: AnthropicOptions["fetch"]) => ChatModel;
const claude: MakeModel = (fetch) => createAnthropicModel({ apiKey: KEY, model: MODEL, fetch });
const LOCAL_MODEL = {
  id: MODEL,
  name: "Gemma",
  address: "http://127.0.0.1:8000",
  keyFile: "/made-up/local-model-key",
};
const local: MakeModel = (fetch) => createLocalModel(LOCAL_MODEL, fetch);

/** A model on a `fetch` that plays one answer for each call and keeps what it was sent. */
function modelOn(make: MakeModel, ...answers: Array<() => Response>) {
  const sent: Array<{ url: string; headers: Headers; redirect: unknown; body: unknown }> = [];
  const model = make(async (url, init) => {
    sent.push({
      url: String(url),
      headers: new Headers(init?.headers as Record<string, string>),
      redirect: init?.redirect,
      body: JSON.parse(String(init?.body)),
    });
    const answer = answers[sent.length - 1];
    if (!answer) {
      throw new Error("The model was called too often");
    }
    return answer();
  });
  return { model, sent };
}

const modelWith = (...answers: Array<() => Response>) => modelOn(claude, ...answers);

/** Every part of one answer, and the error that ended it, if one did. */
async function play(model: ChatModel, request = HELLO) {
  const parts: ModelPart[] = [];
  try {
    for await (const part of model.answer(request, STAYS)) {
      parts.push(part);
    }
  } catch (error) {
    return { parts, error };
  }
  return { parts, error: undefined };
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("createLocalModel", () => {
  it("is a model on this Mac that sends nothing out", () => {
    expect(createLocalModel(LOCAL_MODEL)).toMatchObject({
      name: `Local (${MODEL})`,
      displayName: "Gemma",
      provider: null,
      sendsDataOut: false,
      runsOnThisMac: true,
    });
  });

  it("asks oMLX on this Mac, and takes nothing from the shell's ANTHROPIC_ settings", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "made-up-shell-key");
    vi.stubEnv("ANTHROPIC_AUTH_TOKEN", "made-up-shell-token");
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://elsewhere.example");
    vi.stubEnv(
      "ANTHROPIC_CUSTOM_HEADERS",
      "X-Made-Up: made-up-shell-header\nAuthorization: Bearer made-up-shell-header",
    );
    const { model, sent } = modelOn(local, () => streamed(asText([start, ...stop("end_turn")])));
    await play(model);

    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("http://127.0.0.1:8000/v1/messages");
    expect(sent[0]?.redirect).toBe("error");
    // All of them, so that one from the shell would fail here.
    expect(Object.fromEntries(sent[0]?.headers ?? [])).toEqual({
      accept: "application/json",
      "anthropic-version": "2023-06-01",
      authorization: "Bearer not-needed",
      "content-type": "application/json",
    });
    expect(sent[0]?.body).toEqual({
      model: MODEL,
      max_tokens: 16000,
      stream: true,
      thinking: { type: "enabled", budget_tokens: 4000 },
      messages: [{ role: "user", content: "hello" }],
    });
  });
});

describe("createAnthropicModel", () => {
  it.each([
    { id: "claude-sonnet-5-6", displayName: "Claude Sonnet 5.6" },
    { id: "claude-opus-5-6", displayName: "Claude Opus 5.6" },
    { id: "claude-haiku-5-5", displayName: "Claude Haiku 5.5" },
    { id: MODEL, displayName: MODEL },
  ])("says that $id is $displayName, and that questions go to Anthropic", (row) => {
    const model = createAnthropicModel({ apiKey: KEY, model: row.id });
    expect(model.name).toBe(`Claude (${row.id})`);
    expect(model.displayName).toBe(row.displayName);
    expect(model.provider).toBe("Anthropic");
    expect(model.sendsDataOut).toBe(true);
    expect(model.runsOnThisMac).toBe(false);
  });

  it("sends a plain question with nothing it doesn't need", async () => {
    vi.stubEnv("ANTHROPIC_BASE_URL", "https://elsewhere.example");
    const { model, sent } = modelWith(() => streamed(asText([start, ...stop("end_turn")])));
    await play(model);

    expect(sent).toHaveLength(1);
    expect(sent[0]?.url).toBe("https://api.anthropic.com/v1/messages");
    expect(sent[0]?.headers.get("authorization")).toBe(`Bearer ${KEY}`);
    // All of it, so that a thinking setting or a forced tool would fail here.
    expect(sent[0]?.body).toEqual({
      model: MODEL,
      max_tokens: 16000,
      stream: true,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: "hello" }],
    });
  });

  it("translates the instructions, the tools and a conversation with tool results", async () => {
    const inputSchema = { type: "object", properties: { title: { type: "string" } } };
    const { model, sent } = modelWith(() => streamed(asText([start, ...stop("end_turn")])));
    await play(model, {
      instructions: "Be brief.",
      tools: [{ name: "read_goal", description: "Reads one goal.", inputSchema }],
      conversation: [
        { from: "john", text: "Hi" },
        { from: "enzo", text: "Hello", toolRequests: [] },
        { from: "john", text: "How is it going?" },
        {
          from: "enzo",
          text: "Let me look.",
          toolRequests: [{ id: "a", tool: "read_goal", input: { title: "Learn to sail" } }],
        },
        { from: "tools", results: [{ requestId: "a", text: "On pace", failed: false }] },
        {
          from: "enzo",
          text: "",
          toolRequests: [
            { id: "b", tool: "read_goal", input: { title: "Run" } },
            { id: "c", tool: "read_goal", input: {} },
          ],
        },
        {
          from: "tools",
          results: [
            { requestId: "b", text: "Behind", failed: false },
            { requestId: "c", text: "No title", failed: true },
          ],
        },
      ],
    });

    const use = (id: string, input: object) => ({ type: "tool_use", id, name: "read_goal", input });
    const result = (tool_use_id: string, content: string, is_error: boolean) => ({
      type: "tool_result",
      tool_use_id,
      content,
      is_error,
    });
    expect(sent[0]?.body).toEqual({
      model: MODEL,
      max_tokens: 16000,
      stream: true,
      output_config: { effort: "low" },
      system: "Be brief.",
      tools: [{ name: "read_goal", description: "Reads one goal.", input_schema: inputSchema }],
      messages: [
        { role: "user", content: "Hi" },
        { role: "assistant", content: [{ type: "text", text: "Hello" }] },
        { role: "user", content: "How is it going?" },
        {
          role: "assistant",
          content: [{ type: "text", text: "Let me look." }, use("a", { title: "Learn to sail" })],
        },
        { role: "user", content: [result("a", "On pace", false)] },
        { role: "assistant", content: [use("b", { title: "Run" }), use("c", {})] },
        { role: "user", content: [result("b", "Behind", false), result("c", "No title", true)] },
      ],
    });
  });

  it("streams the text but not the thinking, then ends with the tool requests and the tokens", async () => {
    const { model } = modelWith(() =>
      streamed(
        asText([
          start,
          ...thinkingBlock(0, "They want two goals.", "made-up-signature"),
          ...textBlock(1, "Let me ", "look."),
          ...toolBlock(2, "a", "read_goal", '{"title":', '"Learn to sail"}'),
          ...toolBlock(3, "b", "list_goals"),
          ...stop("tool_use"),
        ]),
      ),
    );

    expect(await play(model)).toEqual({
      parts: [
        { type: "text", text: "Let me " },
        { type: "text", text: "look." },
        {
          type: "end",
          stop: "wants_tool",
          toolRequests: [
            { id: "a", tool: "read_goal", input: { title: "Learn to sail" } },
            { id: "b", tool: "list_goals", input: {} },
          ],
          // What was read from the cache and written to it went in too.
          tokensIn: 3210,
          tokensOut: 42,
        },
      ],
      error: undefined,
    });
  });

  it("gives the text while the response is still open, and stops when the caller leaves", async () => {
    const caller = new AbortController();
    const { model } = modelWith(() =>
      streamed(
        new ReadableStream({
          start(controller) {
            const begun = asText([start, ...textBlock(0, "3 of")]);
            controller.enqueue(new TextEncoder().encode(begun));
          },
        }),
      ),
    );
    const parts = model.answer(HELLO, caller.signal)[Symbol.asyncIterator]();

    expect(await parts.next()).toEqual({ done: false, value: { type: "text", text: "3 of" } });
    const reason = new Error("The caller left");
    const next = parts.next();
    caller.abort(reason);
    await expect(next).rejects.toBe(reason);
  });

  it("throws the caller's reason when they left before the call", async () => {
    const { model, sent } = modelWith();
    const reason = new Error("The caller left");
    const parts = model.answer(HELLO, AbortSignal.abort(reason))[Symbol.asyncIterator]();

    await expect(parts.next()).rejects.toBe(reason);
    expect(sent).toEqual([]);
  });

  it("gives no end when the stream breaks off", async () => {
    const { model } = modelWith(() => streamed(asText([start, ...textBlock(0, "3 of")])));
    expect(await play(model)).toEqual({
      parts: [{ type: "text", text: "3 of" }],
      error: undefined,
    });
  });

  it.each([
    ["end_turn", "finished", textBlock(0, "Yes.")],
    ["stop_sequence", "finished", textBlock(0, "Yes.")],
    ["max_tokens", "cut_off", textBlock(0, "Yes.")],
    ["max_tokens", "cut_off", toolBlock(0, "a", "read_goal", '{"title": "Lea')],
    ["model_context_window_exceeded", "cut_off", textBlock(0, "Yes.")],
    ["refusal", "refused", []],
  ])("turns the stop reason %s into %s", async (reason, expected, blocks) => {
    const { model } = modelWith(() => streamed(asText([start, ...blocks, ...stop(reason)])));
    const { parts, error } = await play(model);

    expect(error).toBeUndefined();
    expect(parts.at(-1)).toEqual({
      type: "end",
      stop: expected,
      toolRequests: [],
      tokensIn: 3210,
      tokensOut: 42,
    });
  });

  const overloaded = { type: "error", error: { type: "overloaded_error", message: "Made up." } };
  const limited = { type: "error", error: { type: "rate_limit_error", message: "Made up." } };

  /** Some text, and then the error that fetch gives when the other side goes away. */
  const lostInTheMiddle = () => {
    let hasBegun = false;
    return streamed(
      new ReadableStream({
        pull(controller) {
          if (hasBegun) {
            controller.error(new TypeError("terminated", { cause: new Error("Made up.") }));
            return;
          }
          hasBegun = true;
          const begun = asText([start, ...textBlock(0, "3 of")]);
          controller.enqueue(new TextEncoder().encode(begun));
        },
      }),
    );
  };

  it.each<[what: string, answer: () => Response, kind: string, make?: MakeModel]>([
    ["authentication_error", () => failedWith(401, "authentication_error"), "bad_key"],
    ["permission_error", () => failedWith(403, "permission_error"), "bad_key"],
    ["a bare 401", () => failedWith(401), "bad_key"],
    ["a bare 403", () => failedWith(403), "bad_key"],
    ["rate_limit_error", () => failedWith(429, "rate_limit_error"), "over_limit"],
    // The type says more than the status, so it goes first.
    ["billing_error", () => failedWith(400, "billing_error"), "over_limit"],
    ["a bare 429", () => failedWith(429), "over_limit"],
    ["a bare 402", () => failedWith(402), "over_limit"],
    ["overloaded_error", () => failedWith(529, "overloaded_error"), "unreachable"],
    ["api_error", () => failedWith(500, "api_error"), "unreachable"],
    // What oMLX answers when the model doesn't fit in memory.
    ["a 507 with api_error", () => failedWith(507, "api_error"), "unreachable"],
    ["timeout_error", () => failedWith(504, "timeout_error"), "unreachable"],
    ["a bare 408", () => failedWith(408), "unreachable"],
    ["a bare 502", () => failedWith(502), "unreachable"],
    [
      "no connection",
      () => {
        throw new TypeError("fetch failed");
      },
      "unreachable",
    ],
    [
      "a timeout",
      () => {
        throw new TypeError("fetch failed", { cause: new Error("Connect Timeout Error") });
      },
      "unreachable",
    ],
    [
      "an overload in the middle",
      () => streamed(asText([start, ...textBlock(0, "3 of"), overloaded])),
      "unreachable",
    ],
    [
      "a limit in the middle",
      () => streamed(asText([start, ...textBlock(0, "3 of"), limited])),
      "over_limit",
    ],
    ["a connection to Claude lost in the middle", lostInTheMiddle, "unreachable"],
    ["a connection to oMLX lost in the middle", lostInTheMiddle, "unreachable", local],
  ])(
    "turns %s into Enzo's own error, and calls once",
    async (_what, answer, kind, make = claude) => {
      const { model, sent } = modelOn(make, answer);
      const { error } = await play(model);

      expect(error).toBeInstanceOf(ModelError);
      expect(error).toMatchObject({ kind });
      // The SDK's error can quote the question.
      expect((error as Error).cause).toBeUndefined();
      expect(sent).toHaveLength(1);
    },
  );

  it.each([
    [
      "a rejected request",
      () => failedWith(400, "invalid_request_error"),
      { name: "BadRequestError", code: "invalid_request_error" },
    ],
    [
      "an unknown model",
      () => failedWith(404, "not_found_error"),
      { name: "NotFoundError", code: "not_found_error" },
    ],
    [
      "a stop reason it doesn't know",
      () => streamed(asText([start, ...stop("pause_turn")])),
      { name: "UnexpectedStop", code: "pause_turn" },
    ],
    ["no stop reason", () => streamed(asText([start, ...stop(null)])), { name: "UnexpectedStop" }],
    [
      "a tool input that can't be read",
      () =>
        streamed(asText([start, ...toolBlock(0, "a", "read_goal", '{"ti'), ...stop("tool_use")])),
      { name: "BadToolInput" },
    ],
  ])("gives a plain error that quotes nothing for %s", async (_what, answer, facts) => {
    const { model, sent } = modelWith(answer);
    const { error } = await play(model);

    expect(error).not.toBeInstanceOf(ModelError);
    expect(error).toMatchObject({
      ...facts,
      message: "The model's provider gave no usable answer",
    });
    expect((error as Error).cause).toBeUndefined();
    expect(sent).toHaveLength(1);
  });

  it.each([
    { which: "Claude", make: claude },
    { which: "the local model", make: local },
  ])("sends $which its thinking back unchanged with the results of the tools", async (row) => {
    const { model, sent } = modelOn(
      row.make,
      () =>
        streamed(
          asText([
            start,
            ...thinkingBlock(0, "I need the goal.", "made-up-signature"),
            ...block(1, { type: "redacted_thinking", data: "made-up-data" }),
            ...textBlock(2, "Let me ", "look."),
            ...toolBlock(3, "a", "read_goal", '{"title":"Learn to sail"}'),
            ...stop("tool_use"),
          ]),
        ),
      () => streamed(asText([start, ...textBlock(0, "On pace."), ...stop("end_turn")])),
    );
    const readGoal = defineChatTool({
      name: "read_goal",
      description: "Reads one goal.",
      access: "read",
      data: "plans",
      input: z.object({ title: z.string() }),
      status: ({ title }) => `Reading ${title}`,
      run: ({ title }) => ({ text: `${title} is on pace`, source: title }),
    });

    const events: ChatEvent[] = [];
    for await (const event of answerQuestion({
      model,
      tools: [readGoal],
      instructions: "",
      conversation: [],
      question: "How is it going?",
      now: TEST_NOW,
      isAiOn: () => true,
      signal: STAYS,
      log: { error: () => {} },
      recorder: { called: () => {}, answered: () => [] },
    })) {
      events.push(event);
    }

    // The whole text, so it holds nothing of the thinking.
    expect(events.at(-1)).toMatchObject({
      type: "done",
      message: { text: "Let me look.\n\nOn pace." },
    });
    expect(JSON.stringify(events)).not.toContain("I need the goal.");
    expect(sent[1]?.body).toMatchObject({
      messages: [
        { role: "user", content: "How is it going?" },
        {
          role: "assistant",
          content: [
            { type: "thinking", thinking: "I need the goal.", signature: "made-up-signature" },
            { type: "redacted_thinking", data: "made-up-data" },
            { type: "text", text: "Let me look." },
            { type: "tool_use", id: "a", name: "read_goal", input: { title: "Learn to sail" } },
          ],
        },
        {
          role: "user",
          content: [
            {
              type: "tool_result",
              tool_use_id: "a",
              content: "Learn to sail is on pace",
              is_error: false,
            },
          ],
        },
      ],
    });
  });
});
