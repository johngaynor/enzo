import { type AnswerChanges, ChatChangeSchema } from "@enzo/shared";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { conversationQueries } from "./conversations.ts";
import { sendJson } from "./http.ts";
import { readAfterLastWrite, taskQueries } from "./tasks.ts";

const sendDecision = (decision: "confirm" | "cancel", answer: AnswerChanges) =>
  sendJson(`/api/chat/changes/${decision}`, z.array(ChatChangeSchema), {
    method: "POST",
    body: answer,
  });

const readConversation = (queryClient: QueryClient, conversationId: number) =>
  queryClient.invalidateQueries({ queryKey: conversationQueries.detail(conversationId).queryKey });

/**
 * Makes every change that an answer proposed. It takes its turn among the task writes. It stays
 * pending until the conversation is read again, also after a failure, since the changes may have
 * been decided on the other device or by a request whose answer was lost.
 */
export function useConfirmChanges() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: taskQueries.all(),
    scope: { id: "tasks" },
    mutationFn: (answer: AnswerChanges) => sendDecision("confirm", answer),
    onSettled: (_changes, _error, { conversationId }) =>
      Promise.all([
        readConversation(queryClient, conversationId),
        readAfterLastWrite(queryClient).everything,
      ]),
  });
}

/** Drops every change that an answer proposed. It stays pending as `useConfirmChanges` does. */
export function useCancelChanges() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (answer: AnswerChanges) => sendDecision("cancel", answer),
    onSettled: (_changes, _error, { conversationId }) =>
      readConversation(queryClient, conversationId),
  });
}
