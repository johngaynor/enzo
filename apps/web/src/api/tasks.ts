import { type Day, type TaskWithHistory, TaskWithHistorySchema } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { deliverableQueries } from "./deliverables.ts";
import { goalQueries } from "./goals.ts";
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

export type TaskWriteOptions<Input> = {
  /**
   * Told of each write that failed, once the screen is back as it was. The
   * mutation's own `error` is only that of the last write, and several can wait.
   */
  onFailed?: (error: Error, input: Input) => void;
};

type TaskWrite<Input> = TaskWriteOptions<Input> & {
  send: (input: Input) => Promise<unknown>;
  /** The day's list with the write in it. */
  change: (tasks: TaskWithHistory[], input: Input) => TaskWithHistory[];
  /**
   * The day's list with only this write taken back, and any later one kept.
   * `before` is the list as it was when the write began.
   */
  undo: (tasks: TaskWithHistory[], before: TaskWithHistory[], input: Input) => TaskWithHistory[];
};

/**
 * A write that the day's list shows at once, and takes back if it fails. The
 * server gets such writes one at a time, in the order they were made.
 */
function useTaskWrite<Input extends { day: Day }>({
  send,
  change,
  undo,
  onFailed,
}: TaskWrite<Input>) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: taskQueries.all(),
    scope: { id: "tasks" },
    mutationFn: send,
    onMutate: async (input) => {
      const { queryKey } = taskQueries.day(input.day);
      await queryClient.cancelQueries({ queryKey });
      const before = queryClient.getQueryData(queryKey);
      queryClient.setQueryData(queryKey, (tasks) => tasks && change(tasks, input));
      return before;
    },
    onError: (error, input, before) => {
      const { queryKey } = taskQueries.day(input.day);
      queryClient.setQueryData(queryKey, (tasks) => tasks && before && undo(tasks, before, input));
      onFailed?.(error, input);
    },
    onSettled: async () => {
      // A list read while another write waits would take that one off the screen. The last one reads it.
      if (queryClient.isMutating({ mutationKey: taskQueries.all() }) > 1) {
        return;
      }
      await Promise.all(
        [taskQueries, deliverableQueries, goalQueries].map((queries) =>
          queryClient.invalidateQueries({ queryKey: queries.all() }),
        ),
      );
    },
  });
}

/** A task to check off or reopen, and the day whose list it is on. */
export type TaskOnDay = { task: TaskWithHistory; day: Day };

function useCheckOff(
  action: "complete" | "reopen",
  doneOn: (day: Day) => Day | null,
  options: TaskWriteOptions<TaskOnDay>,
) {
  return useTaskWrite<TaskOnDay>({
    ...options,
    send: ({ task, day }) =>
      sendJson(`/api/tasks/${task.id}/${action}`, TaskWithHistorySchema, {
        method: "POST",
        body: { day },
      }),
    change: (tasks, { task, day }) =>
      tasks.map((other) => (other.id === task.id ? { ...other, doneOn: doneOn(day) } : other)),
    undo: (tasks, before, { task }) => {
      const old = before.find((other) => other.id === task.id);
      return tasks.map((other) =>
        old && other.id === task.id ? { ...other, doneOn: old.doneOn } : other,
      );
    },
  });
}

/** Checks a task off. The day's list shows it at once. */
export function useCompleteTask(options: TaskWriteOptions<TaskOnDay> = {}) {
  return useCheckOff("complete", (day) => day, options);
}

/** Opens a task that was checked off. The day's list shows it at once. */
export function useReopenTask(options: TaskWriteOptions<TaskOnDay> = {}) {
  return useCheckOff("reopen", () => null, options);
}
