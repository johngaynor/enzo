import {
  type ConversationDetail,
  ConversationDetailSchema,
  ConversationSummarySchema,
  type SavedMessage,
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

function savedTurn(turn: number, question: string, answer: SavedMessage | undefined): ChatTurn {
  const state = answer?.state ?? "stopped";
  return {
    id: `saved ${turn}`,
    number: turn,
    question,
    answer: answer?.text ?? "",
    source: answer?.source ?? undefined,
    state,
    failure: state === "failed" ? NOT_FINISHED : undefined,
  };
}

/** Whether the server has saved what became of the answer to this turn. */
export function isAnswered(detail: ConversationDetail | undefined, turn: number): boolean {
  return detail?.messages.some((saved) => saved.turn === turn && saved.from === "enzo") ?? false;
}

/**
 * Whether the server's copy of the live conversation has a finished answer that the live one
 * lacks, and has all else that the live one shows. The server goes on with an answer when it
 * doesn't see that the connection is lost, as when a phone sleeps. A last question that was
 * never saved is only in the live one, which then stays.
 */
export function hasMoreAnswers(saved: ChatConversation, live: ChatConversation): boolean {
  const stateIn = ({ turns }: ChatConversation, number: number | undefined) =>
    number === undefined ? undefined : turns.find((turn) => turn.number === number)?.state;

  const hasMore = saved.turns.some(
    ({ state, number }) => state === "finished" && stateIn(live, number) !== "finished",
  );
  const last = live.turns.at(-1);
  const hasTheRest = live.turns.every((turn) => {
    const state = stateIn(saved, turn.number);
    const neverSaved = turn.number === undefined && turn !== last;
    return neverSaved || state === "finished" || state === turn.state;
  });
  return hasMore && hasTheRest;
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
