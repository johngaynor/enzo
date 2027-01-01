import { DeliverableWithStateSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { getJson } from "./http.ts";

export const deliverableQueries = {
  all: () => ["deliverables"] as const,
  /** Every deliverable, of every goal. */
  list: () =>
    queryOptions({
      queryKey: [...deliverableQueries.all(), "list"],
      queryFn: ({ signal }) =>
        getJson("/api/deliverables", z.array(DeliverableWithStateSchema), signal),
    }),
};
