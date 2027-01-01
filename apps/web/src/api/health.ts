import { HealthSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
import { getJson } from "./http.ts";

/** The pattern every resource follows: keys and fetch functions together, one file per resource. */
export const healthQueries = {
  all: () => ["health"] as const,
  status: () =>
    queryOptions({
      queryKey: [...healthQueries.all(), "status"],
      queryFn: ({ signal }) => getJson("/api/health", HealthSchema, signal),
    }),
};
