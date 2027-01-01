import { type EditGoal, GoalDetailSchema, GoalWithStatusSchema, type NewGoal } from "@enzo/shared";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { deliverableQueries } from "./deliverables.ts";
import { getJson, sendJson } from "./http.ts";
import { taskQueries } from "./tasks.ts";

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

/** Asks again for the goals, and for the deliverables, since what the API says of one depends on its goal's target date. */
function refreshGoals(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
    queryClient.invalidateQueries({ queryKey: deliverableQueries.all() }),
  ]);
}

/** Changes the fields of a goal that it is given. It stays pending until the goals on the screen are up to date. */
export function useEditGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...fields }: EditGoal & { id: number }) =>
      sendJson(`/api/goals/${id}`, GoalDetailSchema, { method: "PATCH", body: fields }),
    onSettled: () => refreshGoals(queryClient),
  });
}

/** Drops the goal with this id, which keeps it in the records. It stays pending until the goals on the screen are up to date. */
export function useDropGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      sendJson(`/api/goals/${id}/drop`, GoalDetailSchema, { method: "POST" }),
    onSettled: () => refreshGoals(queryClient),
  });
}

/**
 * Deletes the goal with this id, and its deliverables with it. It asks again for the
 * tasks too, since theirs then have none. It stays pending until all of that is up to date.
 */
export function useDeleteGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => sendJson(`/api/goals/${id}`, z.void(), { method: "DELETE" }),
    onSettled: () =>
      Promise.all([
        refreshGoals(queryClient),
        queryClient.invalidateQueries({ queryKey: taskQueries.all() }),
      ]),
  });
}
