import { isDeepStrictEqual } from "node:util";
import type { ChatMessage } from "@enzo/shared";
import type { Config } from "../../config.ts";
import { readEveryTable } from "../../db/export.ts";
import type { Db } from "../../db/open.ts";
import { localModelPick } from "../../domain/chatModel.ts";
import { answerQuestion, type ChatLog } from "../chat.ts";
import { chatInstructions } from "../instructions.ts";
import type { ChatModel } from "../model/model.ts";
import { createTools, toolsFor } from "../tools/index.ts";
import { checkAnswer, proposalFaults } from "./check.ts";
import type { AskQuestion } from "./questions.ts";

/**
 * The model to ask, as `chooseModel` takes it, from what ENZO_ASK_MODEL says. Throws with
 * a line that names the setting to change when that names no model.
 */
export function pickToAsk(
  askModel: string | undefined,
  { anthropicModel, localModel }: Pick<Config, "anthropicModel" | "localModel">,
): string {
  const asked = askModel?.trim() ?? "";
  if (asked === "") {
    return anthropicModel;
  }
  if (asked !== "local") {
    throw new Error('ENZO_ASK_MODEL can only be "local" or empty, so nothing was asked.');
  }
  if (!localModel) {
    throw new Error(
      "ENZO_LOCAL_MODEL names no model, so nothing was asked. Set it to the id that oMLX lists.",
    );
  }
  return localModelPick(localModel.id);
}

export type AskOptions = {
  model: ChatModel;
  /** Filled already, and caught up to `now`. */
  db: Db;
  /** One that follows another comes after it. */
  questions: readonly AskQuestion[];
  now: Date;
  log: ChatLog;
};

/** How one question went. */
export type AskResult = {
  type: "result";
  question: AskQuestion;
  passed: boolean;
  /** The whole answer, or nothing when it ended in an error or wasn't asked. */
  answer?: string;
  /** What was wrong, each a line to print. Empty when it passed. */
  problems: string[];
};

/** What comes after the last result. */
export type AskEnd = {
  type: "end";
  passed: number;
  total: number;
  tokensIn: number;
  tokensOut: number;
  modelName: string;
};

/** What a question ended in: Enzo's message, or why there is none. */
type Reply =
  | {
      message: ChatMessage;
      /** The tool of each change that the answer proposed. */
      proposed: string[];
    }
  | { failure: string };

/**
 * Asks each question once, as the chat does, and gives each result as it ends.
 * A question that fails doesn't stop the others. The chat changes data only after John
 * confirms, and nobody confirms here, so a question after which any row differs fails
 * too.
 */
export async function* askAll(options: AskOptions): AsyncGenerator<AskResult | AskEnd> {
  const { db, questions } = options;
  const tokens = { in: 0, out: 0 };
  const model = countTokens(options.model, tokens);
  /** The questions that were answered, each with its answer, by number. */
  const answered = new Map<number, ChatMessage[]>();
  let passed = 0;

  for (const question of questions) {
    const before = readEveryTable(db);
    const conversation = question.follows === undefined ? [] : answered.get(question.follows);
    const reply: Reply = conversation
      ? await ask({ ...options, model }, question, conversation)
      : { failure: `Not asked, because number ${question.follows} gave no answer.` };
    if ("message" in reply) {
      answered.set(question.number, [{ from: "john", text: question.text }, reply.message]);
    }

    const problems =
      "message" in reply
        ? [
            ...faultLines(reply.message.text, question),
            ...proposalFaults(reply.proposed, question.mustPropose),
          ]
        : [reply.failure];
    if (!isDeepStrictEqual(readEveryTable(db), before)) {
      problems.push("The data was changed.");
    }
    const hasPassed = problems.length === 0;
    passed += hasPassed ? 1 : 0;
    yield {
      type: "result",
      question,
      passed: hasPassed,
      answer: "message" in reply ? reply.message.text : undefined,
      problems,
    };
  }

  yield {
    type: "end",
    passed,
    total: questions.length,
    tokensIn: tokens.in,
    tokensOut: tokens.out,
    modelName: model.name,
  };
}

/** Asks one question through the chat's loop, as the chat's route does, but saves nothing. */
async function ask(
  { model, db, now, log }: AskOptions,
  question: AskQuestion,
  conversation: readonly ChatMessage[],
): Promise<Reply> {
  let proposed: string[] = [];
  const events = answerQuestion({
    model,
    tools: toolsFor(model, createTools(db)),
    instructions: chatInstructions(now),
    conversation,
    question: question.text,
    now,
    // John runs this by hand, whatever his settings say.
    isAiOn: () => true,
    // Nobody leaves before the answer.
    signal: new AbortController().signal,
    log,
    // Saves nothing, unlike the route: a new row would count as changed data.
    recorder: {
      called: () => {},
      answered: ({ proposals = [] }) => {
        proposed = proposals.map(({ tool }) => tool);
        return [];
      },
    },
  });
  for await (const event of events) {
    if (event.type === "done") {
      return { message: event.message, proposed };
    }
    if (event.type === "error") {
      return { failure: event.message };
    }
  }
  return { failure: "The chat ended with no answer." };
}

/**
 * The same model, which also adds up the tokens of its calls. It passes on the
 * very parts that it gets, since the Anthropic adapter finds what Claude was
 * thinking by the list of tool requests itself. A call that breaks off gives no count.
 */
function countTokens(model: ChatModel, tokens: { in: number; out: number }): ChatModel {
  return {
    name: model.name,
    displayName: model.displayName,
    provider: model.provider,
    sendsDataOut: model.sendsDataOut,
    runsOnThisMac: model.runsOnThisMac,
    async *answer(request, signal) {
      for await (const part of model.answer(request, signal)) {
        if (part.type === "end") {
          tokens.in += part.tokensIn;
          tokens.out += part.tokensOut;
        }
        yield part;
      }
    },
  };
}

function faultLines(answer: string, question: AskQuestion): string[] {
  const { missing, forbidden } = checkAnswer(answer, question);
  return [
    ...missing.map((phrase) => `Missing: ${phrase}`),
    ...forbidden.map((phrase) => `Must not say: ${phrase}`),
  ];
}

/** What to print for a question: whether it passed, the answer, and what was wrong. */
export function resultLines({ question, passed, answer, problems }: AskResult): string[] {
  const number = String(question.number).padStart(2);
  return [
    `${passed ? "PASS" : "FAIL"} ${number}. ${question.text}`,
    ...[...(answer?.split("\n") ?? []), ...problems].map((line) =>
      line === "" ? "" : `    ${line}`,
    ),
  ];
}

/** What to print after the last question. */
export function endLines({ passed, total, tokensIn, tokensOut, modelName }: AskEnd): string[] {
  return [
    `${passed} of ${total} passed.`,
    `Tokens: ${tokensIn} in, ${tokensOut} out, with ${modelName}.`,
  ];
}
