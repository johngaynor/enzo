import {
  type Day,
  type ReorderTasks,
  type TaskWithHistory,
  TaskWithHistorySchema,
} from "@enzo/shared";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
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
};

/** A write that the day's list shows and the server hasn't answered yet. */
type Waiting = {
  day: Day;
  /** The list without this write, and without any later one. */
  before: TaskWithHistory[] | undefined;
  change: (tasks: TaskWithHistory[]) => TaskWithHistory[];
};

/** The writes that wait for an answer, first to last, for each cache that they show in. */
const waitingIn = new WeakMap<QueryClient, Waiting[]>();

/** The list of the write's day once it is taken back, with each later one still in it. */
function withoutWrite(write: Waiting, waiting: Waiting[]): TaskWithHistory[] | undefined {
  let tasks = write.before;
  for (const later of waiting.slice(waiting.indexOf(write) + 1)) {
    if (later.day === write.day) {
      // It began with the failed write on the screen, which was never saved.
      later.before = tasks;
      tasks = tasks && later.change(tasks);
    }
  }
  return tasks;
}

/**
 * A write that the day's list shows at once, and takes back if it fails. The
 * server gets such writes one at a time, in the order they were made.
 */
function useTaskWrite<Input extends { day: Day }>({ send, change, onFailed }: TaskWrite<Input>) {
  const queryClient = useQueryClient();
  const waiting = waitingIn.get(queryClient) ?? [];
  waitingIn.set(queryClient, waiting);
  return useMutation({
    mutationKey: taskQueries.all(),
    scope: { id: "tasks" },
    mutationFn: send,
    onMutate: async (input) => {
      const { queryKey } = taskQueries.day(input.day);
      await queryClient.cancelQueries({ queryKey });
      const write: Waiting = {
        day: input.day,
        before: queryClient.getQueryData(queryKey),
        change: (tasks) => change(tasks, input),
      };
      waiting.push(write);
      queryClient.setQueryData(queryKey, (tasks) => tasks && write.change(tasks));
      return write;
    },
    onError: (error, input, write) => {
      if (write) {
        const { queryKey } = taskQueries.day(input.day);
        queryClient.setQueryData(queryKey, withoutWrite(write, waiting));
      }
      onFailed?.(error, input);
    },
    onSettled: async (_data, _error, _input, write) => {
      if (write) {
        waiting.splice(waiting.indexOf(write), 1);
      }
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

/** Puts a day's tasks in a new order. The day's list shows it at once. */
export function useReorderTasks(options: TaskWriteOptions<ReorderTasks> = {}) {
  return useTaskWrite<ReorderTasks>({
    ...options,
    send: (input) =>
      sendJson("/api/tasks/reorder", z.array(TaskWithHistorySchema), {
        method: "POST",
        body: input,
      }),
    change: (tasks, { taskIds }) => {
      // The list may have changed since the order was made. A task that isn't in it goes last.
      const place = ({ id }: TaskWithHistory) =>
        taskIds.includes(id) ? taskIds.indexOf(id) : taskIds.length;
      return tasks.toSorted((a, b) => place(a) - place(b));
    },
  });
}
