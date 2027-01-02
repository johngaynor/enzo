import type {
  ChatChange,
  ChatErrorKind,
  ChatEvent,
  ChatMessage,
  SavedMessage,
  TokenUse,
} from "@enzo/shared";
import { z } from "zod";
import { AppError } from "../domain/errors.ts";
import {
  type ChatModel,
  type ModelEnd,
  ModelError,
  type ModelMessage,
  type ModelTool,
  type ToolRequest,
  type ToolResult,
} from "./model/model.ts";
import type { ChatTool, Proposal } from "./tools/tool.ts";

/** How many times one question may call the model. */
export const MAX_ROUNDS = 6;

/** What John reads when he asks while the AI is off, or turns it off during an answer. */
export const AI_OFF_MESSAGE = "The AI is off. Turn it on in Settings.";

/** What John reads when a question ends with no finished answer. */
const ERROR_MESSAGES: Record<ChatErrorKind, string> = {
  unreachable: "Can't reach the model. The rest of Enzo works as before.",
  bad_key: "The model didn't accept Enzo's key.",
  over_limit: "The model's usage limit has been reached.",
  refused: "The model declined to answer that.",
  cut_off: "The answer was cut off.",
  too_many_rounds: `Enzo stopped after ${MAX_ROUNDS} rounds without reaching an answer.`,
  ai_off: AI_OFF_MESSAGE,
  failed: "Something went wrong on the server.",
};

/** What he reads in their place when the model runs on this Mac, where oMLX serves it. */
const LOCAL_ERROR_MESSAGES: Partial<typeof ERROR_MESSAGES> = {
  unreachable: "Can't reach the model on this Mac. Check that oMLX is running.",
  bad_key: "The model on this Mac didn't accept its key.",
};

/** Never give it a question, an answer, a tool's input, or an error's message, which can hold them. */
export type ChatLog = {
  error: (details: object, message: string) => void;
};

/** One call to the model. Both counts are `null` when it ended before the model gave them. */
export type ModelCall = Omit<TokenUse, "id">;

/** How an answer ended. `text` is all that the caller was given of it. */
export type EndedAnswer = Pick<SavedMessage, "text" | "source"> & {
  state: NonNullable<SavedMessage["state"]>;
  /** What the tools proposed, in the order asked for. Only a finished answer that has some. */
  proposals?: readonly Proposal[];
};

/** Keeps what the loop did. When one of its functions throws, the question ends in an error. */
export type ChatRecorder = {
  /** Called once for each call to the model, however it ended. */
  called: (call: ModelCall) => void;
  /**
   * Called once for each question, before its last event is given, or once the caller has
   * left. It gives the answer's proposals as they were saved, for the `done` event.
   */
  answered: (answer: EndedAnswer) => ChatChange[];
};

export type AnswerOptions = {
  model: ChatModel;
  tools: readonly ChatTool[];
  instructions: string;
  /** What was said before the question, oldest first. */
  conversation: readonly ChatMessage[];
  question: string;
  now: Date;
  /** Asked before each call to the model. Once it says no, the question ends in an `ai_off` error. */
  isAiOn: () => boolean;
  /** Aborted when nobody is waiting for the answer any more. */
  signal: AbortSignal;
  log: ChatLog;
  recorder: ChatRecorder;
};

/** A recorder that logs a failure and remembers it, and never throws. */
type SafeRecorder = ChatRecorder & { readonly hasFailed: boolean };

function asSafeRecorder(recorder: ChatRecorder, log: ChatLog): SafeRecorder {
  let hasFailed = false;
  const attempt = <T>(save: () => T): T | undefined => {
    try {
      return save();
    } catch (error) {
      hasFailed = true;
      log.error(factsOf(error), "What the chat did couldn't be saved");
      return undefined;
    }
  };
  return {
    called: (call) => attempt(() => recorder.called(call)),
    answered: (answer) => attempt(() => recorder.answered(answer)) ?? [],
    get hasFailed() {
      return hasFailed;
    },
  };
}

/**
 * Answers one question. It sends the conversation and the tools to the model,
 * runs the tools that the model asks for, and sends again with their results,
 * until the model answers. The last event is a `done` or an `error`, unless the
 * caller left, and then it just stops. It never tries a failed call again.
 *
 * It saves nothing itself. What the tools propose goes to the recorder with a finished
 * answer, and one that stops or fails drops it.
 *
 * The recorder is given the answer however it ends, but only if the first event
 * was ever asked for: until then none of this runs.
 */
export async function* answerQuestion(options: AnswerOptions): AsyncGenerator<ChatEvent> {
  const recorder = asSafeRecorder(options.recorder, options.log);
  const proposals: Proposal[] = [];
  let text = "";
  let hasEnded = false;
  try {
    for await (const event of playUntilEnd(options, recorder, proposals)) {
      if (event.type === "text") {
        text += event.text;
      }
      if (event.type !== "done" && event.type !== "error") {
        yield event;
        continue;
      }
      hasEnded = true;
      if (event.type === "error") {
        recorder.answered({ text, source: null, state: "failed" });
        yield recorder.hasFailed ? errorEvent("failed") : event;
        return;
      }
      const { message } = event;
      const changes = recorder.answered({
        text,
        source: message.source ?? null,
        state: "finished",
        ...(proposals.length > 0 && { proposals }),
      });
      if (recorder.hasFailed) {
        yield errorEvent("failed");
        return;
      }
      yield changes.length > 0 ? { type: "done", message: { ...message, changes } } : event;
      return;
    }
  } finally {
    // A caller who closes the stream between two events gets here and nowhere else.
    if (!hasEnded) {
      recorder.answered({ text, source: null, state: "stopped" });
    }
  }
}

/** Plays the rounds, and turns whatever goes wrong in them into an `error`. */
async function* playUntilEnd(
  options: AnswerOptions,
  recorder: SafeRecorder,
  proposals: Proposal[],
): AsyncGenerator<ChatEvent> {
  const { model, signal, log } = options;
  try {
    yield* playRounds(options, recorder, proposals);
  } catch (error) {
    if (signal.aborted) {
      return;
    }
    if (error instanceof ModelError) {
      yield errorEvent(error.kind, model.runsOnThisMac);
      return;
    }
    log.error(factsOf(error), "The chat failed");
    yield errorEvent("failed");
  }
}

export function errorEvent(kind: ChatErrorKind, runsOnThisMac = false): ChatEvent {
  const localMessage = runsOnThisMac ? LOCAL_ERROR_MESSAGES[kind] : undefined;
  return { type: "error", kind, message: localMessage ?? ERROR_MESSAGES[kind] };
}

/** Plays the rounds, and adds what the tools propose to `proposals`. */
async function* playRounds(
  options: AnswerOptions,
  recorder: SafeRecorder,
  proposals: Proposal[],
): AsyncGenerator<ChatEvent> {
  const { model, tools, instructions, now, isAiOn, signal, log } = options;
  const modelTools = tools.map(asModelTool);
  let conversation: readonly ModelMessage[] = [
    ...options.conversation.map(asModelMessage),
    { from: "john", text: options.question },
  ];
  /** All the text of the question so far, as John sees it. */
  let answer = "";
  /** What the tools have read so far, each once, in the order asked for. */
  const sources = new Set<string>();

  for (let round = 1; round <= MAX_ROUNDS; round += 1) {
    if (signal.aborted) {
      return;
    }
    if (!isAiOn()) {
      yield errorEvent("ai_off");
      return;
    }
    let roundText = "";
    let end: ModelEnd | undefined;
    try {
      for await (const part of model.answer(
        { instructions, conversation, tools: modelTools },
        signal,
      )) {
        if (part.type === "end") {
          // Kept even when the caller has left, since the tokens were used.
          end = part;
          break;
        }
        if (signal.aborted) {
          return;
        }
        if (part.text === "") {
          continue;
        }
        if (roundText === "" && answer !== "") {
          // Keeps what was said before the tools apart from what comes after them.
          answer += "\n\n";
          yield { type: "text", text: "\n\n" };
          if (signal.aborted) {
            return;
          }
        }
        roundText += part.text;
        answer += part.text;
        yield { type: "text", text: part.text };
      }
    } finally {
      recorder.called({
        calledAt: now.toISOString(),
        model: model.name,
        tokensIn: end?.tokensIn ?? null,
        tokensOut: end?.tokensOut ?? null,
      });
    }
    if (signal.aborted) {
      return;
    }
    if (recorder.hasFailed) {
      // Without this, the next round would use tokens that nobody counts.
      yield errorEvent("failed");
      return;
    }

    if (!end) {
      // The stream stopped in the middle, as it does when the connection is lost.
      yield errorEvent("unreachable", model.runsOnThisMac);
      return;
    }
    if (end.stop === "refused" || end.stop === "cut_off") {
      yield errorEvent(end.stop);
      return;
    }
    if (end.stop === "finished") {
      if (roundText === "") {
        // What it said before a tool isn't an answer, so don't pass it off as one.
        log.error({}, "The model finished with no text");
        yield errorEvent("failed");
        return;
      }
      yield { type: "done", message: { from: "enzo", text: answer, source: sourceLine(sources) } };
      return;
    }
    if (end.toolRequests.length === 0) {
      log.error({}, "The model wanted a tool and named none");
      yield errorEvent("failed");
      return;
    }
    if (round === MAX_ROUNDS) {
      // No round is left to read the results, so the tools don't run.
      break;
    }

    const ran = yield* runTools(end.toolRequests, options);
    for (const { source, proposal } of ran) {
      if (source !== undefined) {
        sources.add(source);
      }
      if (proposal !== undefined) {
        proposals.push(proposal);
      }
    }
    conversation = [
      ...conversation,
      { from: "enzo", text: roundText, toolRequests: end.toolRequests },
      { from: "tools", results: ran.map(({ result }) => result) },
    ];
  }

  yield errorEvent("too_many_rounds");
}

/** Where an answer came from, such as "From: your goals, and your tasks for Wed 10 Mar". */
function sourceLine(sources: ReadonlySet<string>): string | undefined {
  const all = [...sources];
  const last = all.pop();
  if (last === undefined) {
    return undefined;
  }
  return all.length === 0 ? `From: ${last}` : `From: ${all.join(", ")}, and ${last}`;
}

/** What one request gave: what the model reads, and what was read or proposed, unless the tool failed. */
type Ran = { result: ToolResult; source?: string; proposal?: Proposal };

/** A request whose input is checked, or why it can't run. */
type Prepared = { tool: ChatTool; input: unknown; status: string } | { failure: string };

/**
 * Runs every tool asked for, and gives the results in the order of the requests. Those
 * that read run together, and those that write one after another, in that order.
 */
async function* runTools(
  requests: readonly ToolRequest[],
  options: AnswerOptions,
): AsyncGenerator<ChatEvent, Ran[]> {
  const { now, signal, log } = options;
  const ready: { request: ToolRequest; prepared: Prepared }[] = [];
  for (const request of requests) {
    const prepared = await prepare(request, options);
    if (signal.aborted) {
      return [];
    }
    if ("status" in prepared) {
      yield { type: "status", text: prepared.status };
      if (signal.aborted) {
        return [];
      }
    }
    ready.push({ request, prepared });
  }

  const run = async ({ request, prepared }: (typeof ready)[number]): Promise<Ran> => {
    const requestId = request.id;
    if ("failure" in prepared) {
      return { result: { requestId, text: prepared.failure, failed: true } };
    }
    const { tool, input } = prepared;
    try {
      const { text, source, proposal } = await tool.run(input, now);
      return { result: { requestId, text, failed: false }, source, proposal };
    } catch (error) {
      return { result: { requestId, text: failureText(tool, error, log), failed: true } };
    }
  };

  let lastWrite: Promise<unknown> = Promise.resolve();
  return Promise.all(
    ready.map((each) => {
      if (!("tool" in each.prepared) || each.prepared.tool.access === "read") {
        return run(each);
      }
      const ran = lastWrite.then(() => run(each));
      lastWrite = ran;
      return ran;
    }),
  );
}

async function prepare(
  request: ToolRequest,
  { tools, now, log }: AnswerOptions,
): Promise<Prepared> {
  const tool = tools.find(({ name }) => name === request.tool);
  if (!tool) {
    return { failure: `There is no tool called ${request.tool}.` };
  }
  try {
    const checked = await tool.input.safeParseAsync(request.input);
    if (!checked.success) {
      return { failure: `The input isn't valid: ${describeIssues(checked.error)}` };
    }
    return { tool, input: checked.data, status: tool.status(checked.data, now) };
  } catch (error) {
    return { failure: failureText(tool, error, log) };
  }
}

/** What the model reads when a tool failed. Only an AppError's message is written to be read. */
function failureText(tool: ChatTool, error: unknown, log: ChatLog): string {
  if (error instanceof AppError) {
    return error.message;
  }
  log.error({ tool: tool.name, ...factsOf(error) }, "A chat tool failed");
  return `The tool ${tool.name} failed, so what it would have said isn't known.`;
}

function describeIssues(error: z.ZodError): string {
  return error.issues
    .map(({ path, message }) =>
      path.length > 0 ? `${path.map(String).join(".")}: ${message}` : message,
    )
    .join("; ");
}

/** What may be logged of an error. Its message and its stack could hold what John asked. */
export function factsOf(error: unknown): { errorName: string; errorCode?: string } {
  if (!(error instanceof Error)) {
    return { errorName: typeof error };
  }
  return "code" in error && typeof error.code === "string"
    ? { errorName: error.name, errorCode: error.code }
    : { errorName: error.name };
}

function asModelTool(tool: ChatTool): ModelTool {
  return {
    name: tool.name,
    description: tool.description,
    inputSchema: z.toJSONSchema(tool.input, { io: "input" }),
  };
}

function asModelMessage({ from, text }: ChatMessage): ModelMessage {
  return from === "john" ? { from, text } : { from, text, toolRequests: [] };
}
