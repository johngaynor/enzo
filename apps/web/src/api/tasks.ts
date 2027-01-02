import {
  type Day,
  DayListSchema,
  type DayTask,
  type EditTask,
  type NewTask,
  type ReorderTasks,
  type TaskWithHistory,
  TaskWithHistorySchema,
} from "@enzo/shared";
import {
  type DataTag,
  hashKey,
  type QueryClient,
  type QueryKey,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { z } from "zod";
import { deliverableQueries } from "./deliverables.ts";
import { goalQueries } from "./goals.ts";
import { getJson, sendJson } from "./http.ts";
import { refreshSnapshots } from "./snapshots.ts";

export const taskQueries = {
  all: () => ["tasks"] as const,
  /** The tasks of one day, in John's order. */
  day: (day: Day) =>
    queryOptions({
      queryKey: [...taskQueries.all(), "day", day],
      queryFn: ({ signal }) =>
        getJson(`/api/tasks?day=${day}`, z.array(TaskWithHistorySchema), signal),
    }),
  /** One day's list as that day sees it, with the tasks carried over from it, and whether it is open. */
  seenOn: (day: Day) =>
    queryOptions({
      queryKey: [...taskQueries.all(), "seen-on", day],
      queryFn: ({ signal }) => getJson(`/api/days/${day}`, DayListSchema, signal),
    }),
  /** The tasks with no day, with every one that was ever checked off there. */
  unplanned: () =>
    queryOptions({
      queryKey: [...taskQueries.all(), "unplanned"],
      queryFn: ({ signal }) =>
        getJson("/api/tasks?unplanned=true", z.array(TaskWithHistorySchema), signal),
    }),
  /** Every task of one deliverable, done ones too, by day, and then those with none. */
  deliverable: (deliverableId: number) =>
    queryOptions({
      queryKey: [...taskQueries.all(), "deliverable", deliverableId],
      queryFn: ({ signal }) =>
        getJson(
          `/api/tasks?deliverableId=${deliverableId}`,
          z.array(TaskWithHistorySchema),
          signal,
        ),
    }),
};

/**
 * Reads again what a task write changes, at the end of the last write that
 * waits. It gives back the read of the tasks, and that of everything. A write
 * outside this file that calls it has the `mutationKey` and the `scope` of these.
 */
export function readAfterLastWrite(queryClient: QueryClient) {
  // A list read while another write waits would take that one off the screen. The last one reads it.
  if (queryClient.isMutating({ mutationKey: taskQueries.all() }) > 1) {
    return { tasks: undefined, everything: undefined };
  }
  const [tasks, ...others] = [taskQueries, deliverableQueries, goalQueries].map((queries) =>
    queryClient.invalidateQueries({ queryKey: queries.all() }),
  );
  return { tasks, everything: Promise.all([tasks, ...others, refreshSnapshots(queryClient)]) };
}

/** A task to add, for a day or with none. */
export type TaskToAdd = NewTask & { day: Day | null };

/**
 * Adds a task, last on its day, or last among the unplanned ones. It takes its
 * turn among the other task writes, and writes nothing to the cache.
 */
export function useCreateTask() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: taskQueries.all(),
    scope: { id: "tasks" },
    mutationFn: (input: TaskToAdd) =>
      sendJson("/api/tasks", TaskWithHistorySchema, { method: "POST", body: input }),
    onSettled: (_saved, _error, { day, deliverableId }) => {
      // Once its list has the task, a row for the pending one would show it twice.
      // So it waits for that read alone, which has just begun, and for no other list.
      // One that is added to a deliverable shows in the list of that, and not in its day's.
      const { tasks } = readAfterLastWrite(queryClient);
      const queryKey =
        deliverableId == null ? listKey(day) : taskQueries.deliverable(deliverableId).queryKey;
      return tasks && queryClient.refetchQueries({ queryKey }, { cancelRefetch: false });
    },
  });
}

export type TaskWriteOptions<Input, Saved = TaskWithHistory> = {
  /**
   * Told of each write that failed, once the screen is back as it was. The
   * mutation's own `error` is only that of the last write, and several can wait.
   */
  onFailed?: (error: Error, input: Input) => void;
  /**
   * Told of each write that the server saved, with what it answered, before the
   * lists are read again. It is told after John has left the screen too.
   */
  onSaved?: (saved: Saved, input: Input) => void;
};

/** One list that a write shows in, and that list with the write in it. Make one with `listChange`. */
type ListChange = {
  queryKey: QueryKey;
  /** Takes what the query holds, in whatever shape that is, and gives it back in the same one. */
  change: (list: unknown) => unknown;
};

/** A change to the list under a key, in the shape that its own query holds. */
function listChange<List>(
  queryKey: DataTag<QueryKey, List, Error>,
  change: (list: List) => List,
): ListChange {
  // The cache holds a `List` under this key, which the key's own type says.
  return { queryKey, change: change as ListChange["change"] };
}

type TaskWrite<Input, Saved> = TaskWriteOptions<Input, Saved> & {
  send: (input: Input) => Promise<Saved>;
  /** Each list that the write shows in, once. */
  changes: (input: Input) => ListChange[];
};

/** A list that shows a write which the server hasn't answered yet. */
type WaitingChange = ListChange & {
  /** The list without this write, and without any later one. */
  before: unknown;
};

/** A write that waits for an answer, as each list that it shows in. */
type Waiting = WaitingChange[];

/** The writes that wait for an answer, first to last, for each cache that they show in. */
const waitingIn = new WeakMap<QueryClient, Waiting[]>();

/** A list once a failed write is taken out of it, with each later one still in it. */
function withoutWrite(failed: WaitingChange, later: Waiting[]): unknown {
  let list = failed.before;
  for (const write of later.flat()) {
    if (hashKey(write.queryKey) === hashKey(failed.queryKey)) {
      // It began with the failed write on the screen, which was never saved.
      write.before = list;
      list = list && write.change(list);
    }
  }
  return list;
}

/**
 * A write that one or more lists of tasks show at once, and take back if it
 * fails. The server gets such writes one at a time, in the order they were made.
 */
function useTaskWrite<Input, Saved = TaskWithHistory>({
  send,
  changes,
  onFailed,
  onSaved,
}: TaskWrite<Input, Saved>) {
  const queryClient = useQueryClient();
  const waiting = waitingIn.get(queryClient) ?? [];
  waitingIn.set(queryClient, waiting);
  return useMutation({
    mutationKey: taskQueries.all(),
    scope: { id: "tasks" },
    mutationFn: send,
    onMutate: async (input) => {
      const lists = changes(input);
      await Promise.all(lists.map(({ queryKey }) => queryClient.cancelQueries({ queryKey })));
      const write: Waiting = lists.map((list) => ({
        ...list,
        before: queryClient.getQueryData(list.queryKey),
      }));
      waiting.push(write);
      for (const { queryKey, before, change } of write) {
        queryClient.setQueryData(queryKey, before && change(before));
      }
      return write;
    },
    onSuccess: (saved, input) => onSaved?.(saved, input),
    onError: (error, input, write) => {
      if (write) {
        const later = waiting.slice(waiting.indexOf(write) + 1);
        for (const list of write) {
          queryClient.setQueryData(list.queryKey, withoutWrite(list, later));
        }
      }
      onFailed?.(error, input);
    },
    onSettled: async (_data, _error, _input, write) => {
      if (write) {
        waiting.splice(waiting.indexOf(write), 1);
      }
      await readAfterLastWrite(queryClient).everything;
    },
  });
}

/** The key of a day's list, or of the unplanned tasks for `null`. */
const listKey = (day: Day | null) =>
  (day === null ? taskQueries.unplanned() : taskQueries.day(day)).queryKey;

/** A list that loses a task. */
const without = (task: TaskWithHistory) => (tasks: TaskWithHistory[]) =>
  tasks.filter((other) => other.id !== task.id);

/** A task to check off or reopen. */
export type TaskCheckOff = {
  task: TaskWithHistory;
  /**
   * The day whose list it is pressed on, or `null` on the unplanned list. One
   * before `today` is the list of `seenOn`, and the task may be on another by now.
   * On a deliverable's list it is the task's own day.
   */
  day: Day | null;
  /** The day it is now, which a task of a later day or of none counts for when it is checked off. */
  today: Day;
};

function useCheckOff(
  action: "complete" | "reopen",
  doneOn: (input: TaskCheckOff) => Day | null,
  options: TaskWriteOptions<TaskCheckOff>,
) {
  return useTaskWrite<TaskCheckOff>({
    ...options,
    send: ({ task, day }) =>
      sendJson(`/api/tasks/${task.id}/${action}`, TaskWithHistorySchema, {
        method: "POST",
        // The server refuses a day whose list doesn't have the task, and an unplanned one is on none.
        body: day === null ? undefined : { day },
      }),
    changes: (input) => {
      const { task, day, today } = input;
      const countsFor = doneOn(input);
      // Checked off for a day that is over, it goes back there. Where a reopened one
      // goes is the server's to decide.
      const backTo = countsFor !== null && countsFor < today ? { day: countsFor } : {};
      const ofDeliverable =
        task.deliverableId === null
          ? []
          : [
              listChange(taskQueries.deliverable(task.deliverableId).queryKey, (tasks) =>
                tasks.map((other) =>
                  other.id === task.id ? { ...other, doneOn: countsFor, ...backTo } : other,
                ),
              ),
            ];
      if (day === null || day >= today) {
        return [
          listChange(listKey(day), (tasks) =>
            tasks.map((other) => (other.id === task.id ? { ...other, doneOn: countsFor } : other)),
          ),
          ...ofDeliverable,
        ];
      }
      const state: DayTask["state"] = countsFor === null ? "open" : "done";
      const seen = listChange(taskQueries.seenOn(day).queryKey, (list) => ({
        ...list,
        tasks: list.tasks.map((other) =>
          other.id === task.id ? { ...other, doneOn: countsFor, state } : other,
        ),
      }));
      // One that goes back to that day leaves the list it is on now.
      return countsFor === null || task.day === day
        ? [seen, ...ofDeliverable]
        : [seen, listChange(listKey(task.day), without(task)), ...ofDeliverable];
    },
  });
}

/**
 * Checks a task off. Its day's list and its deliverable's show it at once. On the
 * list of a day that is over, the task counts for that day, and the list it is on
 * now loses it. Any other task counts for today, as the server has it.
 */
export function useCompleteTask(options: TaskWriteOptions<TaskCheckOff> = {}) {
  return useCheckOff(
    "complete",
    ({ day, today }) => (day !== null && day < today ? day : today),
    options,
  );
}

/** Opens a task that was checked off. Its day's list and its deliverable's show it at once. */
export function useReopenTask(options: TaskWriteOptions<TaskCheckOff> = {}) {
  return useCheckOff("reopen", () => null, options);
}

/** Puts a day's tasks in a new order. The day's list shows it at once. */
export function useReorderTasks(options: TaskWriteOptions<ReorderTasks, TaskWithHistory[]> = {}) {
  return useTaskWrite<ReorderTasks, TaskWithHistory[]>({
    ...options,
    send: (input) =>
      sendJson("/api/tasks/reorder", z.array(TaskWithHistorySchema), {
        method: "POST",
        body: input,
      }),
    changes: ({ day, taskIds }) => {
      // The list may have changed since the order was made. A task that isn't in it goes last.
      const place = ({ id }: TaskWithHistory) =>
        taskIds.includes(id) ? taskIds.indexOf(id) : taskIds.length;
      return [listChange(listKey(day), (tasks) => tasks.toSorted((a, b) => place(a) - place(b)))];
    },
  });
}

/** A task, and the day to put it on, or `null` to leave it unplanned. */
export type TaskToMove = { task: TaskWithHistory; day: Day | null };

/** Puts a task last on another day, or last among the unplanned ones. Both lists show it at once. */
export function useMoveTask(options: TaskWriteOptions<TaskToMove> = {}) {
  return useTaskWrite<TaskToMove>({
    ...options,
    send: ({ task, day }) =>
      sendJson(`/api/tasks/${task.id}`, TaskWithHistorySchema, { method: "PATCH", body: { day } }),
    changes: ({ task, day }) => {
      if (day === task.day) {
        return [];
      }
      return [
        listChange(listKey(task.day), without(task)),
        // It is there already when an earlier try was saved and only its answer was lost.
        listChange(listKey(day), (tasks) => [...without(task)(tasks), { ...task, day }]),
      ];
    },
  });
}

/** A task, and the fields of it to change. */
export type TaskToEdit = { task: TaskWithHistory; fields: EditTask };

/** Changes the fields of a task that it is given. No list shows it before the server has saved it. */
export function useEditTask(options: TaskWriteOptions<TaskToEdit> = {}) {
  return useTaskWrite<TaskToEdit>({
    ...options,
    send: ({ task, fields }) =>
      sendJson(`/api/tasks/${task.id}`, TaskWithHistorySchema, { method: "PATCH", body: fields }),
    changes: () => [],
  });
}

/** A task to delete, and the day whose list it is on, or `null` on the unplanned list. */
export type TaskToDelete = { task: TaskWithHistory; day: Day | null };

/** Deletes a task. Its list shows it until the server has answered and the lists are read again. */
export function useDeleteTask(options: TaskWriteOptions<TaskToDelete, void> = {}) {
  return useTaskWrite<TaskToDelete, void>({
    ...options,
    send: ({ task }) => sendJson(`/api/tasks/${task.id}`, z.void(), { method: "DELETE" }),
    changes: () => [],
  });
}
