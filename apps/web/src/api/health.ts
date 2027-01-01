import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { getJson } from "./http.ts";

// This shape moves to @enzo/shared once the server's schemas are there.
const Health = z.object({
  ok: z.boolean(),
  today: z.string(),
  todayIsOpen: z.boolean(),
});

/** The pattern every resource follows: keys and fetch functions together, one file per resource. */
export const healthQueries = {
  all: () => ["health"] as const,
  status: () =>
    queryOptions({
      queryKey: [...healthQueries.all(), "status"],
      queryFn: ({ signal }) => getJson("/api/health", Health, signal),
    }),
};
