import { type AnswerChanges, ChatChangeSchema } from "@enzo/shared";
import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { conversationQueries } from "./conversations.ts";
import { sendJson } from "./http.ts";
import { readAfterLastWrite, taskQueries } from "./tasks.ts";

const sendDecision = (decision: "confirm" | "cancel" | "undo", answer: AnswerChanges) =>
  sendJson(`/api/chat/changes/${decision}`, z.array(ChatChangeSchema), {
    method: "POST",
    body: answer,
  });

/** Reads a conversation again, and the list, which says whether a change is confirmed in it. */
const readConversation = (queryClient: QueryClient, conversationId: number) =>
  Promise.all(
    [conversationQueries.detail(conversationId), conversationQueries.list()].map(({ queryKey }) =>
      queryClient.invalidateQueries({ queryKey }),
    ),
  );

/**
 * Makes every change that an answer proposed, or takes them back. It takes its turn among the
 * task writes. It stays pending until the conversation is read again, also after a failure, since
 * the changes may have been decided on the other device or by a request whose answer was lost.
 */
function usePlanWrite(decision: "confirm" | "undo") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: taskQueries.all(),
    scope: { id: "tasks" },
    mutationFn: (answer: AnswerChanges) => sendDecision(decision, answer),
    onSettled: (_changes, _error, { conversationId }) =>
      Promise.all([
        readConversation(queryClient, conversationId),
        readAfterLastWrite(queryClient).everything,
      ]),
  });
}

/** Makes every change that an answer proposed. */
export const useConfirmChanges = () => usePlanWrite("confirm");

/** Takes back every change of an answer that was confirmed. */
export const useUndoChanges = () => usePlanWrite("undo");

/** Drops every change that an answer proposed. It stays pending as `useConfirmChanges` does. */
export function useCancelChanges() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (answer: AnswerChanges) => sendDecision("cancel", answer),
    onSettled: (_changes, _error, { conversationId }) =>
      readConversation(queryClient, conversationId),
  });
}
