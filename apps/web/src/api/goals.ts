import { GoalDetailSchema, GoalWithStatusSchema, type NewGoal } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { refreshGoalsAndDeliverables } from "./deliverables.ts";
import { getJson, sendJson } from "./http.ts";

export const goalQueries = {
  all: () => ["goals"] as const,
  /** Every goal, whatever its status, by target date. */
  list: () =>
    queryOptions({
      queryKey: [...goalQueries.all(), "list"],
      queryFn: ({ signal }) => getJson("/api/goals", z.array(GoalWithStatusSchema), signal),
    }),
};

/** Adds a goal. It stays pending until the goals on the screen are up to date. */
export function useCreateGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewGoal) =>
      sendJson("/api/goals", GoalDetailSchema, { method: "POST", body: input }),
    onSettled: () => refreshGoalsAndDeliverables(queryClient),
  });
}
