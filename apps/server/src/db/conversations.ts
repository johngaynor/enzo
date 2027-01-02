import type {
  Conversation,
  ConversationMessage,
  ConversationSummary,
  SavedMessage,
} from "@enzo/shared";
import { and, asc, desc, eq } from "drizzle-orm";
import { listChangesByTurn, listConversationsWithConfirmed } from "./chatChanges.ts";
import type { Queryable } from "./open.ts";
import { conversationMessages, conversations } from "./schema.ts";

/** Saves a new conversation and gives back its row. Save its first question in the same transaction. */
export function addConversation(db: Queryable, startedAt: string): Conversation {
  return db.insert(conversations).values({ startedAt }).returning().get();
}

export function findConversation(db: Queryable, id: number): Conversation | undefined {
  return db.select().from(conversations).where(eq(conversations.id, id)).get();
}

/** Every conversation with its first question and whether a change is confirmed in it, newest first. */
export function listConversations(db: Queryable): ConversationSummary[] {
  const withConfirmed = listConversationsWithConfirmed(db);
  return db
    .select({
      id: conversations.id,
      startedAt: conversations.startedAt,
      firstQuestion: conversationMessages.text,
    })
    .from(conversations)
    .innerJoin(
      conversationMessages,
      and(
        eq(conversationMessages.conversationId, conversations.id),
        eq(conversationMessages.turn, 1),
        eq(conversationMessages.from, "john"),
      ),
    )
    .orderBy(desc(conversations.startedAt), desc(conversations.id))
    .all()
    .map((summary) => ({ ...summary, hasConfirmedChange: withConfirmed.has(summary.id) }));
}

/**
 * What was said in a conversation, by turn, each question before its answer, and
 * with an answer the changes that it proposed.
 */
export function listMessages(db: Queryable, conversationId: number): ConversationMessage[] {
  const byTurn = listChangesByTurn(db, conversationId);
  return (
    db
      .select()
      .from(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId))
      // "john" sorts after "enzo", and the question comes first.
      .orderBy(asc(conversationMessages.turn), desc(conversationMessages.from))
      .all()
      .map((message) => {
        const changes = byTurn.get(message.turn);
        return message.from === "enzo" && changes ? { ...message, changes } : message;
      })
  );
}

export function addQuestion(
  db: Queryable,
  conversationId: number,
  turn: number,
  text: string,
): void {
  db.insert(conversationMessages).values({ conversationId, turn, from: "john", text }).run();
}

/**
 * Saves how the answer of a turn ended, and says whether it did. It does nothing when
 * the conversation was deleted meanwhile.
 */
export function addAnswer(
  db: Queryable,
  conversationId: number,
  turn: number,
  answer: Pick<SavedMessage, "text" | "source"> & { state: NonNullable<SavedMessage["state"]> },
): boolean {
  if (!findConversation(db, conversationId)) {
    return false;
  }
  const { text, source, state } = answer;
  db.insert(conversationMessages)
    .values({ conversationId, turn, from: "enzo", text, source, state })
    .run();
  return true;
}

/**
 * Deletes a conversation, and says whether there was one. The foreign key
 * deletes its messages, its proposed changes and the records to undo them with it. A
 * task that John confirmed stays. What its calls used stays in `token_uses`.
 */
export function deleteConversation(db: Queryable, id: number): boolean {
  return db.delete(conversations).where(eq(conversations.id, id)).run().changes > 0;
}
