import type { ChatChange, RecordedRow, SavedChatChange } from "@enzo/shared";
import { and, asc, eq, type SQL } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { chatChanges, chatUndoRecords } from "./schema.ts";

/** A change as an answer proposed it, before it is saved. */
export type NewChatChange = Pick<SavedChatChange, "tool" | "input" | "summary">;

/** The chat tools that delete something, which the Chat screen shows differently. */
export const DELETING_TOOLS: readonly string[] = [
  "delete_goal",
  "delete_deliverable",
  "delete_task",
];

/** What may become of a change that waits. */
type Decision = "confirmed" | "cancelled";

/**
 * Saves what an answer proposed, in order. Without `cancelledAt` the changes wait for
 * John, and with it they are saved as cancelled then. Save the answer in the same
 * transaction.
 */
export function addChatChanges(
  db: Queryable,
  conversationId: number,
  turn: number,
  changes: readonly NewChatChange[],
  cancelledAt: string | null,
): void {
  for (const [place, { tool, input, summary }] of changes.entries()) {
    const state = cancelledAt === null ? "waiting" : "cancelled";
    db.insert(chatChanges)
      .values({
        conversationId,
        turn,
        place,
        tool,
        input,
        summary,
        state,
        decidedAt: cancelledAt,
      })
      .run();
  }
}

/** Every change proposed in a conversation, or in one turn of it, in order. */
export function listChatChanges(
  db: Queryable,
  conversationId: number,
  turn?: number,
): SavedChatChange[] {
  return db
    .select()
    .from(chatChanges)
    .where(inAnswers(conversationId, turn))
    .orderBy(asc(chatChanges.turn), asc(chatChanges.place))
    .all();
}

/** What each answer of a conversation proposed, in order, as the API gives it, by the answer's turn. */
export function listChangesByTurn(
  db: Queryable,
  conversationId: number,
): Map<number, ChatChange[]> {
  const recorded = new Set(
    db
      .select({ turn: chatUndoRecords.turn })
      .from(chatUndoRecords)
      .where(eq(chatUndoRecords.conversationId, conversationId))
      .all()
      .map(({ turn }) => turn),
  );
  const byTurn = new Map<number, ChatChange[]>();
  for (const { id, turn, tool, summary, state } of listChatChanges(db, conversationId)) {
    const change: ChatChange = { id, summary, state };
    if (state === "confirmed" && recorded.has(turn)) {
      change.canUndo = true;
    }
    if (DELETING_TOOLS.includes(tool)) {
      change.deletes = true;
    }
    byTurn.set(turn, [...(byTurn.get(turn) ?? []), change]);
  }
  return byTurn;
}

/** What one answer proposed, in order, as the API gives it. */
export function listAnswerChanges(
  db: Queryable,
  conversationId: number,
  turn: number,
): ChatChange[] {
  return listChangesByTurn(db, conversationId).get(turn) ?? [];
}

/** The ids of the conversations that have a confirmed change. */
export function listConversationsWithConfirmed(db: Queryable): Set<number> {
  const found = db
    .selectDistinct({ id: chatChanges.conversationId })
    .from(chatChanges)
    .where(eq(chatChanges.state, "confirmed"))
    .all();
  return new Set(found.map(({ id }) => id));
}

/** Confirms or cancels the changes that wait in a conversation, or in one turn of it. */
export function decideChatChanges(
  db: Queryable,
  conversationId: number,
  turn: number | undefined,
  state: Decision,
  decidedAt: string,
): void {
  db.update(chatChanges)
    .set({ state, decidedAt })
    .where(and(inAnswers(conversationId, turn), eq(chatChanges.state, "waiting")))
    .run();
}

/** Marks the confirmed changes of an answer as undone. Put their rows back in the same transaction. */
export function markChatChangesUndone(db: Queryable, conversationId: number, turn: number): void {
  db.update(chatChanges)
    .set({ state: "undone" })
    .where(and(inAnswers(conversationId, turn), eq(chatChanges.state, "confirmed")))
    .run();
}

/** Saves which rows confirming an answer's changes touched. Confirm them in the same transaction. */
export function addUndoRecord(
  db: Queryable,
  conversationId: number,
  turn: number,
  rows: RecordedRow[],
): void {
  db.insert(chatUndoRecords).values({ conversationId, turn, rows }).run();
}

/** The rows that confirming an answer's changes touched, or undefined when there is no record of it. */
export function findUndoRecord(
  db: Queryable,
  conversationId: number,
  turn: number,
): RecordedRow[] | undefined {
  return db
    .select({ rows: chatUndoRecords.rows })
    .from(chatUndoRecords)
    .where(and(eq(chatUndoRecords.conversationId, conversationId), eq(chatUndoRecords.turn, turn)))
    .get()?.rows;
}

function inAnswers(conversationId: number, turn: number | undefined): SQL | undefined {
  return and(
    eq(chatChanges.conversationId, conversationId),
    turn === undefined ? undefined : eq(chatChanges.turn, turn),
  );
}
