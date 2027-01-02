import { ChatStatusSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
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
