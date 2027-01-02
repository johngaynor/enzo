import type {
  Conversation,
  ConversationMessage,
  ConversationSummary,
  SavedMessage,
} from "@enzo/shared";
import { and, asc, desc, eq } from "drizzle-orm";
import { asChatChange, listChatChanges } from "./chatChanges.ts";
import type { Queryable } from "./open.ts";
import { conversationMessages, conversations } from "./schema.ts";

/** Saves a new conversation and gives back its row. Save its first question in the same transaction. */
export function addConversation(db: Queryable, startedAt: string): Conversation {
  return db.insert(conversations).values({ startedAt }).returning().get();
}

export function findConversation(db: Queryable, id: number): Conversation | undefined {
  return db.select().from(conversations).where(eq(conversations.id, id)).get();
}

/** Every conversation with its first question, newest first. */
export function listConversations(db: Queryable): ConversationSummary[] {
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
    .all();
}

/**
 * What was said in a conversation, by turn, each question before its answer, and
 * with an answer the changes that it proposed.
 */
export function listMessages(db: Queryable, conversationId: number): ConversationMessage[] {
  const changes = listChatChanges(db, conversationId);
  return (
    db
      .select()
      .from(conversationMessages)
      .where(eq(conversationMessages.conversationId, conversationId))
      // "john" sorts after "enzo", and the question comes first.
      .orderBy(asc(conversationMessages.turn), desc(conversationMessages.from))
      .all()
      .map((message) => {
        const proposed = changes.filter(({ turn }) => turn === message.turn);
        return message.from === "enzo" && proposed.length > 0
          ? { ...message, changes: proposed.map(asChatChange) }
          : message;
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
 * deletes its messages and its proposed changes with it. A task that John confirmed
 * stays. What its calls used stays in `token_uses`.
 */
export function deleteConversation(db: Queryable, id: number): boolean {
  return db.delete(conversations).where(eq(conversations.id, id)).run().changes > 0;
}
