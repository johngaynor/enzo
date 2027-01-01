import {
  DeliverableDetailSchema,
  DeliverableWithStateSchema,
  type NewDeliverable,
} from "@enzo/shared";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { goalQueries } from "./goals.ts";
import { getJson, sendJson } from "./http.ts";

export const deliverableQueries = {
  all: () => ["deliverables"] as const,
  /** Every deliverable of every goal, by start date. */
  list: () =>
    queryOptions({
      queryKey: [...deliverableQueries.all(), "list"],
      queryFn: ({ signal }) =>
        getJson("/api/deliverables", z.array(DeliverableWithStateSchema), signal),
    }),
};

/**
 * Asks again for the goals and the deliverables, for after a write to either. A
 * goal's progress and pace follow its deliverables, and whether a deliverable is
 * due after its goal's target date follows the goal.
 */
export async function refreshGoalsAndDeliverables(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
    queryClient.invalidateQueries({ queryKey: deliverableQueries.all() }),
  ]);
}

/** Adds a deliverable. It stays pending until what the screen shows is up to date. */
export function useCreateDeliverable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewDeliverable) =>
      sendJson("/api/deliverables", DeliverableDetailSchema, { method: "POST", body: input }),
    onSettled: () => refreshGoalsAndDeliverables(queryClient),
  });
}
