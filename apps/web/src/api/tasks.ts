import { type Day, type NewTask, TaskWithHistorySchema } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";

export const taskQueries = {
  all: () => ["tasks"] as const,
  /** The tasks of one day, in John's order. */
  day: (day: Day) =>
    queryOptions({
      queryKey: [...taskQueries.all(), "day", day],
      queryFn: ({ signal }) =>
        getJson(`/api/tasks?day=${day}`, z.array(TaskWithHistorySchema), signal),
    }),
};

/** Adds a task, last on its day. It stays pending until the tasks on the screen are up to date. */
export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewTask) =>
      sendJson("/api/tasks", TaskWithHistorySchema, { method: "POST", body: input }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: taskQueries.all() }),
  });
}
