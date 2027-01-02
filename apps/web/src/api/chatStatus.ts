import { ChatStatusSchema } from "@enzo/shared";
import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { getJson } from "./http.ts";

export const chatStatusQueries = {
  all: () => ["chat-status"] as const,
  /** Which model answers, where questions are sent, and how the key is. */
  current: () =>
    queryOptions({
      queryKey: [...chatStatusQueries.all(), "current"],
      queryFn: ({ signal }) => getJson("/api/chat/status", ChatStatusSchema, signal),
    }),
};

/** How often an open screen asks again, since a restart with another key changes where questions go. */
const ASK_EVERY_MS = 5_000;

/** The chat's status, once a loader has read it, kept up to date while the screen is open. */
export function useChatStatus() {
  return useSuspenseQuery({ ...chatStatusQueries.current(), refetchInterval: ASK_EVERY_MS }).data;
}
