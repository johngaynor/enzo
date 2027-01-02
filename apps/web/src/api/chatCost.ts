import { ChatCostSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
import { getJson } from "./http.ts";

export const chatCostQueries = {
  all: () => ["chat-cost"] as const,
  /** What the chat has cost since the 1st, by the server's clock. */
  thisMonth: () =>
    queryOptions({
      queryKey: [...chatCostQueries.all(), "this-month"],
      queryFn: ({ signal }) => getJson("/api/chat/cost", ChatCostSchema, signal),
    }),
};
