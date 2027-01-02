import {
  type AnswerChanges,
  AnswerChangesSchema,
  type ChatChange,
  ChatChangeSchema,
  type RecordedRow,
  type SavedChatChange,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { refuseStaleDelete } from "../ai/tools/deletes.ts";
import { applyChange } from "../changes/applyChange.ts";
import { recordWrite, undoWrite } from "../changes/recordWrite.ts";
import {
  addUndoRecord,
  DELETING_TOOLS,
  decideChatChanges,
  findUndoRecord,
  listAnswerChanges,
  listChatChanges,
  markChatChangesUndone,
} from "../db/chatChanges.ts";
import { findConversation, listMessages } from "../db/conversations.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { AppError, ConflictError, NotFoundError } from "../domain/errors.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { hidingSurprises } from "./chat.ts";

export type ChatChangeRouteOptions = {
  db: Db;
  now: () => Date;
};

const decision = {
  body: AnswerChangesSchema,
  response: { 200: z.array(ChatChangeSchema) },
};

/**
 * /api/chat/changes: confirm or cancel all that one answer proposed, or undo it once it
 * is confirmed. Only confirming applies a change of the chat. Each answers with the
 * answer's changes as they are now, and with 409 when none of them waits, or for undoing
 * when there is nothing to undo. None calls the model, so all work while the AI is off and
 * over the monthly limit.
 *
 * Confirming first catches up on what is due, outside its own transaction, and then
 * applies every change that waits, in order. When one is refused, none is applied and
 * all of them still wait. A delete is also refused once its summary no longer holds, and
 * is done already when a change before it took the row along. It records every row that
 * this touched.
 *
 * Undoing catches up too, and then puts those rows back as they were. It is refused, and
 * puts nothing back, when that would lose something done since.
 */
export const chatChangeRoutes: FastifyPluginAsyncZod<ChatChangeRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post("/confirm", { schema: decision }, async ({ body, log }) => {
    const moment = now();
    runCatchUp(db, moment);
    return hidingSurprises(log, "A proposed change couldn't be saved", () =>
      inTransaction(db, (tx) => {
        const waiting = waitingOrRefuse(tx, body);
        // All of them before the first change, which may take along what a later one deletes.
        for (const change of waiting) {
          orConflict(() => refuseStaleDelete(tx, change));
        }
        const rows = recordWrite(tx, () => {
          for (const change of waiting) {
            orConflict(() => applyInTurn(tx, change, moment));
          }
        });
        addUndoRecord(tx, body.conversationId, body.turn, rows);
        return decide(tx, body, "confirmed", moment);
      }),
    );
  });

  app.post("/cancel", { schema: decision }, async ({ body, log }) =>
    hidingSurprises(log, "A proposed change couldn't be cancelled", () =>
      inTransaction(db, (tx) => {
        waitingOrRefuse(tx, body);
        return decide(tx, body, "cancelled", now());
      }),
    ),
  );

  app.post("/undo", { schema: decision }, async ({ body, log }) => {
    const moment = now();
    runCatchUp(db, moment);
    return hidingSurprises(log, "A confirmed change couldn't be undone", () =>
      inTransaction(db, (tx) => {
        const { conversationId, turn } = body;
        const { rows, writtenAt } = recordOrRefuse(tx, body);
        undoWrite(tx, rows, { writtenAt, now: moment });
        markChatChangesUndone(tx, conversationId, turn);
        return listAnswerChanges(tx, conversationId, turn);
      }),
    );
  });
};

/** The changes of an answer, in order. Refuses a conversation or a turn that isn't there. */
function changesOrRefuse(
  db: Queryable,
  { conversationId, turn }: AnswerChanges,
): SavedChatChange[] {
  if (!findConversation(db, conversationId)) {
    throw new NotFoundError("There is no conversation with that number.");
  }
  if (!listMessages(db, conversationId).some((message) => message.turn === turn)) {
    throw new NotFoundError("There is no question with that number in this conversation.");
  }
  return listChatChanges(db, conversationId, turn);
}

/** The changes of an answer that wait, in order, or a refusal when there are none. */
function waitingOrRefuse(db: Queryable, answer: AnswerChanges): SavedChatChange[] {
  const waiting = changesOrRefuse(db, answer).filter(({ state }) => state === "waiting");
  if (waiting.length === 0) {
    throw new ConflictError("Nothing is waiting for your answer.");
  }
  return waiting;
}

/** The rows that confirming an answer touched, and when, or a refusal when it isn't confirmed or has no record. */
function recordOrRefuse(
  db: Queryable,
  answer: AnswerChanges,
): { rows: RecordedRow[]; writtenAt: Date } {
  const confirmed = changesOrRefuse(db, answer).find(({ state }) => state === "confirmed");
  const rows = confirmed && findUndoRecord(db, answer.conversationId, answer.turn);
  if (!rows || !confirmed.decidedAt) {
    throw new ConflictError("There is nothing to undo.");
  }
  return { rows, writtenAt: new Date(confirmed.decidedAt) };
}

/**
 * Applies a change after those before it in its answer. What a delete is for was there
 * before the first of them, so when it is gone, one of them deleted it, such as its goal's.
 */
function applyInTurn(tx: Queryable, change: SavedChatChange, now: Date): void {
  try {
    applyChange(tx, change, now);
  } catch (error) {
    if (!(error instanceof NotFoundError && DELETING_TOOLS.includes(change.tool))) {
      throw error;
    }
  }
}

/** Does a part of a confirm. Whatever rule refuses it, the change can't be made as things stand now. */
function orConflict(work: () => void): void {
  try {
    work();
  } catch (error) {
    if (error instanceof AppError && error.statusCode !== 409) {
      throw new ConflictError(error.message);
    }
    throw error;
  }
}

function decide(
  tx: Queryable,
  { conversationId, turn }: AnswerChanges,
  state: "confirmed" | "cancelled",
  now: Date,
): ChatChange[] {
  decideChatChanges(tx, conversationId, turn, state, now.toISOString());
  return listAnswerChanges(tx, conversationId, turn);
}
