import {
  type ConversationDetail,
  ConversationDetailSchema,
  type ConversationMessage,
  ConversationSummarySchema,
} from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { z } from "zod";
import type { ChatConversation, ChatTurn } from "./chat.ts";
import { getJson, sendJson } from "./http.ts";

const root = getRouteApi("__root__");

const NOT_FINISHED = "The answer wasn't finished.";

export const conversationQueries = {
  all: () => ["conversations"] as const,
  /** Every conversation with its first question, newest first. */
  list: () =>
    queryOptions({
      queryKey: [...conversationQueries.all(), "list"],
      queryFn: ({ signal }) =>
        getJson("/api/conversations", z.array(ConversationSummarySchema), signal),
    }),
  /** One conversation with everything in it. */
  detail: (conversationId: number) =>
    queryOptions({
      queryKey: [...conversationQueries.all(), "detail", conversationId],
      queryFn: ({ signal }) =>
        getJson(`/api/conversations/${conversationId}`, ConversationDetailSchema, signal),
    }),
};

/** A saved conversation, as the Chat screen shows it. */
export function savedConversation({ id, messages }: ConversationDetail): ChatConversation {
  const answers = new Map(
    messages.filter(({ from }) => from === "enzo").map((answer) => [answer.turn, answer]),
  );
  return {
    key: String(id),
    id,
    turns: messages
      .filter(({ from }) => from === "john")
      .map(({ turn, text }) => savedTurn(turn, text, answers.get(turn))),
    lastTurn: Math.max(0, ...messages.map(({ turn }) => turn)),
  };
}

function savedTurn(
  turn: number,
  question: string,
  answer: ConversationMessage | undefined,
): ChatTurn {
  const state = answer?.state ?? "stopped";
  return {
    id: `saved ${turn}`,
    numbers: [turn],
    question,
    answer: answer?.text ?? "",
    source: answer?.source ?? undefined,
    changes: answer?.changes,
    state,
    failure: state === "failed" ? NOT_FINISHED : undefined,
  };
}

/** Whether the server has saved what became of the answer to this turn. */
export function isAnswered(detail: ConversationDetail | undefined, turn: number): boolean {
  return detail?.messages.some((saved) => saved.turn === turn && saved.from === "enzo") ?? false;
}

/**
 * Whether the answer ended here before it was whole, or wasn't saved yet when its question was
 * read. The server may still get all of it.
 */
export function endedEarly({ state }: ChatTurn): boolean {
  return state === "failed" || state === "stopped";
}

/**
 * A live turn, with what became of each change that it proposed once the server's copy has that.
 * A change that still waits there may be cancelled here already, when the copy is the older.
 */
function withDecisions(turn: ChatTurn, saved: ChatConversation | undefined): ChatTurn {
  const number = turn.numbers.at(-1);
  if (!turn.changes || number === undefined) {
    return turn;
  }
  const copies = saved?.turns.find(({ numbers }) => numbers.includes(number))?.changes ?? [];
  const decided = new Map(
    copies.filter(({ state }) => state !== "waiting").map((change) => [change.id, change]),
  );
  return { ...turn, changes: turn.changes.map((change) => decided.get(change.id) ?? change) };
}

/**
 * The live conversation, with the server's answer in place of each that ended early here and that
 * the server has finished, in any of its tries, and with what became of the changes that the
 * others proposed. The server goes on with an answer when it doesn't see that the connection is
 * lost, as when a phone sleeps.
 */
export function withFinishedAnswers(
  live: ChatConversation,
  saved: ChatConversation | undefined,
): ChatConversation {
  const turns = live.turns.map((turn) => {
    if (!endedEarly(turn)) {
      return withDecisions(turn, saved);
    }
    const whole = saved?.turns.find(
      ({ numbers, state }) =>
        state === "finished" && numbers.some((number) => turn.numbers.includes(number)),
    );
    return whole ? { ...whole, id: turn.id } : turn;
  });
  return { ...live, turns };
}

/**
 * Deletes the conversation with this id. It stays pending until what the screen shows is up to
 * date. `onDeleted` runs for every one, also when another delete was begun meanwhile.
 */
export function useDeleteConversation({ onDeleted }: { onDeleted: (id: number) => void }) {
  const queryClient = useQueryClient();
  const chat = root.useRouteContext({ select: (context) => context.chat });
  return useMutation({
    mutationFn: (id: number) =>
      sendJson(`/api/conversations/${id}`, z.void(), { method: "DELETE" }),
    onSuccess: (_, id) => {
      chat.forget(id);
      onDeleted(id);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: conversationQueries.all() }),
  });
}
