import Anthropic, {
  APIConnectionError,
  APIError,
  type ClientOptions,
  type Anthropic as Sdk,
} from "@anthropic-ai/sdk";
import type { ModelChoice } from "@enzo/shared";
import { type LocalModel, localModelPick } from "../../domain/chatModel.ts";
import {
  type ChatModel,
  type ModelEnd,
  ModelError,
  type ModelErrorKind,
  type ModelMessage,
  type ModelPart,
  type ModelRequest,
  type StopReason,
  type ToolRequest,
} from "./model.ts";

/** The most that one call may write, thinking included. Past it the answer is cut off. */
const MAX_TOKENS = 16_000;

/**
 * The models that Settings always offers, in its order, with what a person calls each. Any
 * other goes by its id. Each supports low effort, which the adapter asks for.
 */
const DISPLAY_NAMES = new Map([
  ["claude-sonnet-5-6", "Claude Sonnet 5.6"],
  ["claude-opus-5-6", "Claude Opus 5.6"],
  ["claude-haiku-5-5", "Claude Haiku 5.5"],
]);

const displayNameOf = (model: string) => DISPLAY_NAMES.get(model) ?? model;

/**
 * The models to pick from: the ones above, then each of `others` that isn't among them, and the
 * one on this Mac last, if there is one. Its pick may be in `others` too.
 */
export function modelChoices(
  localModel: LocalModel | undefined,
  ...others: string[]
): ModelChoice[] {
  const ids = new Set([...DISPLAY_NAMES.keys(), ...others]);
  const local: ModelChoice[] = [];
  if (localModel) {
    const id = localModelPick(localModel.id);
    ids.delete(id);
    local.push({ id, name: localModel.name, runsOnThisMac: true });
  }
  return [...[...ids].map((id) => ({ id, name: displayNameOf(id) })), ...local];
}

const STOP_REASONS = new Map<string | null, StopReason>([
  ["end_turn", "finished"],
  ["stop_sequence", "finished"],
  ["tool_use", "wants_tool"],
  ["max_tokens", "cut_off"],
  ["model_context_window_exceeded", "cut_off"],
  ["refusal", "refused"],
]);

const ERROR_TYPES = new Map<string | null, ModelErrorKind>([
  ["authentication_error", "bad_key"],
  ["permission_error", "bad_key"],
  ["rate_limit_error", "over_limit"],
  ["billing_error", "over_limit"],
  ["overloaded_error", "unreachable"],
  ["api_error", "unreachable"],
  ["timeout_error", "unreachable"],
]);

const ERROR_STATUSES = new Map<number, ModelErrorKind>([
  [401, "bad_key"],
  [403, "bad_key"],
  [402, "over_limit"],
  [429, "over_limit"],
  [408, "unreachable"],
]);

export type AnthropicOptions = {
  apiKey: string;
  /** The model's name, as Anthropic has it. */
  model: string;
  /** Stands in for the network in tests, so that none calls Anthropic. */
  fetch?: ClientOptions["fetch"];
  /** Another server that takes Anthropic's requests. Anthropic's own when left out. */
  baseURL?: string;
  /** What to ask of the model's thinking, in place of Claude's low effort. */
  thinking?: Sdk.ThinkingConfigEnabled;
} & Partial<Omit<ChatModel, "answer">>;

/**
 * A model behind Anthropic's API. It is Claude, and each question leaves the Mac Studio,
 * unless the options say otherwise, as `createLocalModel` does.
 */
export function createAnthropicModel({
  apiKey,
  model,
  fetch,
  baseURL = "https://api.anthropic.com",
  thinking,
  name = `Claude (${model})`,
  displayName = displayNameOf(model),
  provider = "Anthropic",
  sendsDataOut = true,
  runsOnThisMac = false,
}: AnthropicOptions): ChatModel {
  const client = new Anthropic({
    apiKey,
    fetch,
    // Said here, so that no ANTHROPIC_ setting in the shell changes where questions
    // go, or has the SDK print or trace what they say.
    baseURL,
    logLevel: "off",
    openTelemetry: false,
    // Only John asking again sends a question twice.
    maxRetries: 0,
    // No token from the shell, and no redirect to another computer.
    ...(runsOnThisMac ? { authToken: null, fetchOptions: { redirect: "error" } } : {}),
  });

  /**
   * What Claude said when it asked for tools, by the requests that the loop got.
   * Claude needs its thinking back unchanged with the results, and Enzo's own
   * shapes have no place for it. An entry goes when the loop lets its requests go.
   */
  const said = new WeakMap<readonly ToolRequest[], Sdk.ContentBlockParam[]>();

  async function* answer(request: ModelRequest, signal: AbortSignal): AsyncGenerator<ModelPart> {
    const reply = new Reply();
    try {
      const events = await client.messages.create(asParams(model, request, said, thinking), {
        signal,
      });
      for await (const event of events) {
        const text = reply.add(event);
        if (text) {
          yield { type: "text", text };
        }
        if (reply.isWhole) {
          break;
        }
      }
    } catch (error) {
      signal.throwIfAborted();
      throw asEnzoError(error);
    }
    // The SDK ends a stream without an error when it is aborted in the middle.
    signal.throwIfAborted();
    if (reply.isWhole) {
      const end = reply.end();
      said.set(end.toolRequests, reply.content(end.toolRequests));
      yield end;
    }
  }

  return { name, displayName, provider, sendsDataOut, runsOnThisMac, answer };
}

function asParams(
  model: string,
  { instructions, conversation, tools }: ModelRequest,
  said: WeakMap<readonly ToolRequest[], Sdk.ContentBlockParam[]>,
  thinking: Sdk.ThinkingConfigEnabled | undefined,
): Sdk.MessageCreateParamsStreaming {
  // Claude's thinking and the choice of a tool stay at the model's defaults. Claude
  // refuses a request that turns thinking off or forces a tool.
  return {
    model,
    max_tokens: MAX_TOKENS,
    stream: true,
    ...(thinking ? { thinking } : { output_config: { effort: "low" } }),
    messages: conversation.map((message) => asMessageParam(message, said)),
    ...(instructions === "" ? {} : { system: instructions }),
    ...(tools.length === 0
      ? {}
      : {
          tools: tools.map(({ name, description, inputSchema }) => ({
            name,
            description,
            input_schema: { ...inputSchema, type: "object" as const },
          })),
        }),
  };
}

function asMessageParam(
  message: ModelMessage,
  said: WeakMap<readonly ToolRequest[], Sdk.ContentBlockParam[]>,
): Sdk.MessageParam {
  if (message.from === "john") {
    return { role: "user", content: message.text };
  }
  if (message.from === "tools") {
    return {
      role: "user",
      content: message.results.map(({ requestId, text, failed }) => ({
        type: "tool_result",
        tool_use_id: requestId,
        content: text,
        is_error: failed,
      })),
    };
  }
  const { text, toolRequests } = message;
  return {
    role: "assistant",
    content: said.get(toolRequests) ?? [
      ...(text === "" ? [] : [{ type: "text" as const, text }]),
      ...toolRequests.map(asToolUse),
    ],
  };
}

function asToolUse({ id, tool, input }: ToolRequest): Sdk.ToolUseBlockParam {
  return { type: "tool_use", id, name: tool, input };
}

/** A tool request whose input is still arriving, as pieces of JSON. */
type OpenToolUse = { type: "tool_use"; id: string; name: string; json: string };

type Block =
  | { type: "text"; text: string }
  | { type: "thinking"; thinking: string; signature: string }
  | { type: "redacted_thinking"; data: string }
  | OpenToolUse;

/** One response, put together from the events of its stream. */
class Reply {
  /** Whether the last event has come. Without it the connection was lost. */
  isWhole = false;
  readonly #blocks = new Map<number, Block>();
  #stopReason: string | null = null;
  readonly #tokens = {
    input_tokens: 0,
    cache_creation_input_tokens: 0,
    cache_read_input_tokens: 0,
    output_tokens: 0,
  };

  /** Takes the next event, and gives the text for John in it, if there is any. */
  add(event: Sdk.RawMessageStreamEvent): string | undefined {
    switch (event.type) {
      case "message_start":
        this.#count(event.message.usage);
        return undefined;
      case "content_block_start":
        return this.#open(event.index, event.content_block);
      case "content_block_delta":
        return this.#grow(event.index, event.delta);
      case "message_delta":
        this.#stopReason = event.delta.stop_reason;
        this.#count(event.usage);
        return undefined;
      case "message_stop":
        this.isWhole = true;
        return undefined;
      default:
        return undefined;
    }
  }

  end(): ModelEnd {
    const stop = STOP_REASONS.get(this.#stopReason);
    if (!stop) {
      throw plainError("UnexpectedStop", this.#stopReason);
    }
    const tokens = this.#tokens;
    return {
      type: "end",
      stop,
      // A reply that was cut off can hold half a request, which nobody may run.
      toolRequests: stop === "wants_tool" ? this.#toolRequests() : [],
      tokensIn:
        tokens.input_tokens + tokens.cache_creation_input_tokens + tokens.cache_read_input_tokens,
      tokensOut: tokens.output_tokens,
    };
  }

  /** All of the reply in its order, to send back. `requests` are its own, with their inputs read. */
  content(requests: readonly ToolRequest[]): Sdk.ContentBlockParam[] {
    const uses = new Map(requests.map((request) => [request.id, asToolUse(request)]));
    return [...this.#blocks.values()].flatMap((block): Sdk.ContentBlockParam[] => {
      if (block.type === "tool_use") {
        const use = uses.get(block.id);
        return use ? [use] : [];
      }
      // The API refuses a text block that is empty.
      return block.type === "text" && block.text === "" ? [] : [block];
    });
  }

  #open(index: number, block: Sdk.RawContentBlockStartEvent["content_block"]): string | undefined {
    switch (block.type) {
      case "text":
        this.#blocks.set(index, { type: "text", text: block.text });
        return block.text;
      case "thinking": {
        const { thinking, signature } = block;
        this.#blocks.set(index, { type: "thinking", thinking, signature });
        return undefined;
      }
      case "redacted_thinking":
        this.#blocks.set(index, { type: "redacted_thinking", data: block.data });
        return undefined;
      case "tool_use":
        this.#blocks.set(index, { type: "tool_use", id: block.id, name: block.name, json: "" });
        return undefined;
      default:
        // The other kinds come only from tools that Anthropic runs, and Enzo asks for none.
        return undefined;
    }
  }

  #grow(index: number, delta: Sdk.RawContentBlockDelta): string | undefined {
    const block = this.#blocks.get(index);
    if (delta.type === "text_delta" && block?.type === "text") {
      block.text += delta.text;
      return delta.text;
    }
    if (delta.type === "thinking_delta" && block?.type === "thinking") {
      block.thinking += delta.thinking;
    } else if (delta.type === "signature_delta" && block?.type === "thinking") {
      block.signature += delta.signature;
    } else if (delta.type === "input_json_delta" && block?.type === "tool_use") {
      block.json += delta.partial_json;
    }
    return undefined;
  }

  /** Each count is the whole so far, so the last one holds. A null says nothing new. */
  #count(usage: Sdk.Usage | Sdk.MessageDeltaUsage): void {
    const tokens = this.#tokens;
    tokens.input_tokens = usage.input_tokens ?? tokens.input_tokens;
    tokens.cache_creation_input_tokens =
      usage.cache_creation_input_tokens ?? tokens.cache_creation_input_tokens;
    tokens.cache_read_input_tokens =
      usage.cache_read_input_tokens ?? tokens.cache_read_input_tokens;
    tokens.output_tokens = usage.output_tokens ?? tokens.output_tokens;
  }

  #toolRequests(): ToolRequest[] {
    return [...this.#blocks.values()]
      .filter((block) => block.type === "tool_use")
      .map(({ id, name, json }) => ({ id, tool: name, input: readInput(json) }));
  }
}

/** A tool that takes nothing can come with no input at all. */
function readInput(json: string): unknown {
  if (json === "") {
    return {};
  }
  try {
    return JSON.parse(json);
  } catch {
    // What JSON.parse throws quotes the input.
    throw plainError("BadToolInput");
  }
}

/** None keeps the SDK's error as its cause, since that can quote the question or the key. */
function asEnzoError(error: unknown): Error {
  const kind = kindOf(error);
  if (kind) {
    return new ModelError(kind);
  }
  return plainError(
    error instanceof Error ? error.name : typeof error,
    error instanceof APIError ? error.type : null,
  );
}

function kindOf(error: unknown): ModelErrorKind | undefined {
  if (error instanceof APIConnectionError) {
    return "unreachable";
  }
  if (!(error instanceof APIError)) {
    return undefined;
  }
  // The type goes first. An error in the middle of a stream has no status.
  const status: number | undefined = error.status;
  const byType = ERROR_TYPES.get(error.type);
  if (byType || status === undefined) {
    return byType;
  }
  return ERROR_STATUSES.get(status) ?? (status >= 500 ? "unreachable" : undefined);
}

/** A failure that is none of Enzo's kinds. The loop logs its name and its code, and no more. */
function plainError(name: string, code?: string | null): Error {
  const error = new Error("The model's provider gave no usable answer");
  error.name = name;
  return code ? Object.assign(error, { code }) : error;
}
