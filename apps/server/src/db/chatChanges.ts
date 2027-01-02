import type { ChatChange, SavedChatChange } from "@enzo/shared";
import { and, asc, eq, type SQL } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { chatChanges } from "./schema.ts";

/** A change as an answer proposed it, before it is saved. */
export type NewChatChange = Pick<SavedChatChange, "tool" | "input" | "summary">;

/** What may become of a change that waits. */
type Decision = Exclude<ChatChange["state"], "waiting">;

/** A change as the API gives it. */
export function asChatChange({ id, summary, state }: SavedChatChange): ChatChange {
  return { id, summary, state };
}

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

function inAnswers(conversationId: number, turn: number | undefined): SQL | undefined {
  return and(
    eq(chatChanges.conversationId, conversationId),
    turn === undefined ? undefined : eq(chatChanges.turn, turn),
  );
}
