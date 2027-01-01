import { type EditGoal, GoalDetailSchema, GoalWithStatusSchema, type NewGoal } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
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
    onSettled: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
  });
}

/** Changes the fields of a goal that it is given. It stays pending until the goals on the screen are up to date. */
export function useEditGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...fields }: EditGoal & { id: number }) =>
      sendJson(`/api/goals/${id}`, GoalDetailSchema, { method: "PATCH", body: fields }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
  });
}

/** Drops the goal with this id, which keeps it in the records. It stays pending until the goals on the screen are up to date. */
export function useDropGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      sendJson(`/api/goals/${id}/drop`, GoalDetailSchema, { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
  });
}
