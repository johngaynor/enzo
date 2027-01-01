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
    question,
    answer: answer?.text ?? "",
    source: answer?.source ?? undefined,
    state,
    failure: state === "failed" ? NOT_FINISHED : undefined,
  };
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
