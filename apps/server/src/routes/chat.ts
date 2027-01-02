import { Readable } from "node:stream";
import {
  API_ERROR_CODES,
  type ChatChange,
  ChatCostSchema,
  type ChatEvent,
  ChatEventSchema,
  type ChatMessage,
  type ChatQuestion,
  ChatQuestionSchema,
  ChatStatusSchema,
  SaveKeySchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import {
  AI_OFF_MESSAGE,
  answerQuestion,
  type ChatLog,
  type EndedAnswer,
  errorEvent,
  factsOf,
} from "../ai/chat.ts";
import { chatInstructions } from "../ai/instructions.ts";
import { modelChoices } from "../ai/model/anthropic.ts";
import type { ModelInUse } from "../ai/model/choose.ts";
import { removeKey, saveKey } from "../ai/model/keyFile.ts";
import { toolsFor } from "../ai/tools/index.ts";
import type { ChatTool } from "../ai/tools/tool.ts";
import { addChatChanges, decideChatChanges, listAnswerChanges } from "../db/chatChanges.ts";
import {
  addAnswer,
  addConversation,
  addQuestion,
  findConversation,
  listMessages,
} from "../db/conversations.ts";
import { type Db, inTransaction } from "../db/open.ts";
import { getChatModel, getSetting } from "../db/settings.ts";
import { addTokenUse, listTokenUses } from "../db/tokenUses.ts";
import { chatCost, checkMonthlyLimit, type ModelPrices, monthBounds } from "../domain/chatCost.ts";
import type { LocalModel } from "../domain/chatModel.ts";
import { earlierTurns, nextTurn } from "../domain/conversations.ts";
import { AppError, ConflictError, NotFoundError } from "../domain/errors.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type ChatRouteOptions = {
  db: Db;
  now: () => Date;
  /** Asked once for each question, which keeps the model that it started with. */
  modelInUse: ModelInUse;
  /** The id of the model that answers until John picks one. It stays a choice. */
  configuredModel: string;
  /** The model on this Mac, which is a choice too. */
  localModel: LocalModel | undefined;
  /** Every tool of the chat. `toolsFor` says which of them the model in use may call. */
  tools: readonly ChatTool[];
  /** The path of the key's file, never what is in it. */
  keyFile: string;
  /** What each of Anthropic's models costs. */
  prices: ModelPrices;
  /** Whether a question can be dictated, as things are when it is called. */
  canTranscribe: () => boolean;
};

/**
 * POST /api/chat: saves a question, and answers it as a stream of server-sent
 * events, each a ChatEvent. Once the stream has begun the status is 200, so a
 * failure is an `error` event. The answer is saved however it ends, and a finished
 * one with the changes that it proposed. The chat changes data only after John
 * confirms, with POST /api/chat/changes/confirm. A new question cancels what still
 * waits in its conversation. The route first catches up on what is due, since no tool
 * writes and a day's tasks depend on it. While the AI is off it answers 409 and saves
 * nothing, and turning it off during an answer stops the next call to the model. It
 * also answers 409 and saves nothing once the month's cost has reached John's limit,
 * unless the model on this Mac will answer, which costs nothing.
 *
 * GET /api/chat/status: which model answers, which company questions are sent to,
 * whether the model runs on this Mac, whether there is a key and where its file goes,
 * which models John can pick, and whether a recording can be transcribed. Never the key.
 *
 * PUT /api/chat/key: saves Anthropic's key in its file, in place of the one that is there.
 * The next question goes by it. No answer and no log line ever holds a key.
 *
 * DELETE /api/chat/key: deletes that file, also when there is none. The stand-in answers
 * from the next question.
 *
 * GET /api/chat/cost: what the calls of this month cost, and which models have no price.
 */
export const chatRoutes: FastifyPluginAsyncZod<ChatRouteOptions> = async (app, options) => {
  const { db, now, modelInUse, configuredModel, localModel } = options;
  const { tools, keyFile, prices, canTranscribe } = options;
  const isAiOn = () => getSetting(db, "use-ai").value === "on";

  const costOfMonth = (moment: Date) => {
    const { from, until } = monthBounds(moment);
    return chatCost(listTokenUses(db, from.toISOString(), until.toISOString()), prices);
  };

  app.post(
    "/",
    { schema: { body: ChatQuestionSchema, response: { 200: z.custom<Readable>() } } },
    async (request, reply) => {
      if (!isAiOn()) {
        throw new ConflictError(AI_OFF_MESSAGE, API_ERROR_CODES.aiOff);
      }
      const moment = now();
      const { log } = request;
      // Before the question is saved, so that a failure here leaves none unanswered.
      runCatchUp(db, moment);
      const { model } = modelInUse();
      if (!model.runsOnThisMac) {
        checkMonthlyLimit(costOfMonth(moment).dollars, getSetting(db, "ai-monthly-limit").value);
      }
      const modelTools = toolsFor(model, tools);
      const { conversationId, turn, earlier } = saveQuestion(db, request.body, moment, log);
      // Nobody reads the rest once the client has gone, so the model stops too.
      const client = new AbortController();
      reply.raw.once("close", () => client.abort());

      let hasAnswered = false;
      const answered = (answer: EndedAnswer) => {
        hasAnswered = true;
        return saveAnswer(db, conversationId, turn, answer, now());
      };
      const events = answerQuestion({
        model,
        tools: modelTools,
        instructions: chatInstructions(moment),
        conversation: earlier,
        question: request.body.question,
        now: moment,
        isAiOn,
        signal: client.signal,
        log,
        recorder: { called: (call) => addTokenUse(db, call), answered },
      });
      reply.header("content-type", "text/event-stream");
      reply.header("cache-control", "no-cache");
      const stream = Readable.from(
        asServerSentEvents({ type: "conversation", id: conversationId, turn }, events, log),
      );
      stream.once("close", () => {
        // A client that left before the loop began: nothing in the loop has run.
        if (!hasAnswered) {
          try {
            answered({ text: "", source: null, state: "stopped" });
          } catch (error) {
            log.error(factsOf(error), "A stopped answer couldn't be saved");
          }
        }
      });
      return stream;
    },
  );

  app.get("/status", { schema: { response: { 200: ChatStatusSchema } } }, async () => {
    const { model, keyState } = modelInUse();
    const pick = getChatModel(db, configuredModel, localModel);
    return {
      name: model.name,
      displayName: model.displayName,
      provider: model.provider,
      sendsDataOut: model.sendsDataOut,
      runsOnThisMac: model.runsOnThisMac,
      keyState,
      keyFile,
      models: modelChoices(localModel, configuredModel, pick),
      canTranscribe: canTranscribe(),
    };
  });

  app.put(
    "/key",
    { schema: { body: SaveKeySchema, response: { 204: z.undefined() } } },
    async (request, reply) => {
      try {
        saveKey(keyFile, request.body.key);
      } catch (error) {
        request.log.error(factsOf(error), "The key couldn't be saved");
        throw new AppError(500, API_ERROR_CODES.internal, "The key couldn't be saved.");
      }
      reply.code(204);
    },
  );

  app.delete("/key", { schema: { response: { 204: z.undefined() } } }, async (request, reply) => {
    try {
      removeKey(keyFile);
    } catch (error) {
      request.log.error(factsOf(error), "The key couldn't be removed");
      throw new AppError(500, API_ERROR_CODES.internal, "The key couldn't be removed.");
    }
    reply.code(204);
  });

  app.get("/cost", { schema: { response: { 200: ChatCostSchema } } }, async () =>
    costOfMonth(now()),
  );
};

/**
 * Does some work of the chat that saves something. The root's error handler logs an
 * error whole, and the database's own can hold what John asked or a task's title, so a
 * surprise doesn't get there: only its facts are logged, with `failed`.
 */
export function hidingSurprises<T>(log: ChatLog, failed: string, work: () => T): T {
  try {
    return work();
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }
    log.error(factsOf(error), failed);
    throw new AppError(500, API_ERROR_CODES.internal, "Something went wrong on the server.");
  }
}

/**
 * Saves how an answer ended, with what it proposed, and gives those changes. They wait
 * for John, unless another question was asked in the conversation meanwhile, which
 * cancels them. A conversation that was deleted meanwhile keeps nothing.
 */
function saveAnswer(
  db: Db,
  conversationId: number,
  turn: number,
  { proposals = [], ...answer }: EndedAnswer,
  now: Date,
): ChatChange[] {
  return inTransaction(db, (tx) => {
    if (!addAnswer(tx, conversationId, turn, answer) || proposals.length === 0) {
      return [];
    }
    const isOvertaken = listMessages(tx, conversationId).at(-1)?.turn !== turn;
    addChatChanges(tx, conversationId, turn, proposals, isOvertaken ? now.toISOString() : null);
    return listAnswerChanges(tx, conversationId, turn);
  });
}

/**
 * Saves a question as the next turn of its conversation, or of a new one, and
 * gives what was said before it. What still waited in the conversation is cancelled.
 */
function saveQuestion(
  db: Db,
  { conversationId, question }: ChatQuestion,
  now: Date,
  log: ChatLog,
): { conversationId: number; turn: number; earlier: ChatMessage[] } {
  return hidingSurprises(log, "A question couldn't be saved", () =>
    inTransaction(db, (tx) => {
      const conversation =
        conversationId === undefined
          ? addConversation(tx, now.toISOString())
          : findConversation(tx, conversationId);
      if (!conversation) {
        throw new NotFoundError("There is no conversation with that number.");
      }
      // First, so that the model is told of it. A refused question undoes it.
      decideChatChanges(tx, conversation.id, undefined, "cancelled", now.toISOString());
      const messages = listMessages(tx, conversation.id);
      const turn = nextTurn(messages);
      addQuestion(tx, conversation.id, turn, question);
      return { conversationId: conversation.id, turn, earlier: earlierTurns(messages) };
    }),
  );
}

/**
 * Where the question was saved, then the answer. Fastify doesn't check a stream
 * against the response schema, so each event is checked here.
 */
async function* asServerSentEvents(
  saved: Extract<ChatEvent, { type: "conversation" }>,
  events: AsyncIterable<ChatEvent>,
  log: ChatLog,
): AsyncGenerator<string> {
  yield asServerSentEvent(saved);
  for await (const event of events) {
    const checked = ChatEventSchema.safeParse(event);
    if (!checked.success) {
      log.error({ type: event.type }, "A chat event didn't fit its schema");
      yield asServerSentEvent(errorEvent("failed"));
      return;
    }
    yield asServerSentEvent(checked.data);
  }
}

/** JSON has no line breaks of its own, so one `data:` line always holds the whole event. */
function asServerSentEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}
