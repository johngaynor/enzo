import { ChatStatusSchema, type SaveKey } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";

export const chatStatusQueries = {
  all: () => ["chat-status"] as const,
  /** Which model answers, where questions are sent, and how the key is. */
  current: () =>
    queryOptions({
      queryKey: [...chatStatusQueries.all(), "current"],
      queryFn: ({ signal }) => getJson("/api/chat/status", ChatStatusSchema, signal),
    }),
};

/** How often an open screen asks again, since a key saved on the other device changes where questions go. */
const ASK_EVERY_MS = 5_000;

/** The chat's status, once a loader has read it, kept up to date while the screen is open. */
export function useChatStatus() {
  return useSuspenseQuery({ ...chatStatusQueries.current(), refetchInterval: ASK_EVERY_MS }).data;
}

/** Saves Anthropic's key in place of the one that is there, and reads the status again. */
export function useSaveAnthropicKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveKey) =>
      sendJson("/api/chat/key", z.void(), { method: "PUT", body: input }),
    // Also after a failure, since a save with no answer may have reached the server.
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatStatusQueries.all() }),
  });
}

/** Deletes Anthropic's key, and reads the status again. */
export function useRemoveAnthropicKey() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => sendJson("/api/chat/key", z.void(), { method: "DELETE" }),
    // Also after a failure, since a removal with no answer may have reached the server.
    onSettled: () => queryClient.invalidateQueries({ queryKey: chatStatusQueries.all() }),
  });
}
