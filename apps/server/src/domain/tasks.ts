import {
  type Day,
  type DayTask,
  dayAfter,
  dayOf,
  type EditTask,
  isDayOpen,
  type Task,
  type TaskMove,
  type TaskWithHistory,
} from "@enzo/shared";
import { ConflictError } from "./errors.ts";

/**
 * The day that a task completed at `now` counts for: the day whose list it was
 * checked off on when that day is over, and today for a later one or for `null`.
 */
export function dayCompleted(listDay: Day | null, now: Date): Day {
  const today = dayOf(now);
  return listDay !== null && listDay < today ? listDay : today;
}

/** Whether `move` was made after `other`. Of two at the same moment, the one with the higher id was. */
export function isNewer(move: TaskMove, other: TaskMove): boolean {
  // Moments from the database are all written in one form, which sorts as text.
  return move.movedAt === other.movedAt ? move.id > other.id : move.movedAt > other.movedAt;
}

/**
 * A task with how many times it was carried over, and the day it was last moved
 * from by hand. The moves are the task's own, in any order.
 */
export function withHistory(task: Task, moves: TaskMove[]): TaskWithHistory {
  let carryOverCount = 0;
  let lastLeft: TaskMove | undefined;
  for (const move of moves) {
    if (move.reason === "carry_over") {
      carryOverCount += 1;
    } else if (move.fromDay !== null && (!lastLeft || isNewer(move, lastLeft))) {
      lastLeft = move;
    }
  }
  return { ...task, carryOverCount, movedFrom: lastLeft?.fromDay ?? null };
}

/**
 * A task as the list of `day` shows it at `now`. It is planned for that day or
 * was carried over from it. The moves are the task's own, in any order. Only
 * those made before it was first carried over from the day count as its history.
 */
export function asDaySees(task: Task, moves: TaskMove[], day: Day, now: Date): DayTask {
  let firstOver: TaskMove | undefined;
  for (const move of moves) {
    const isOver = move.reason === "carry_over" && move.fromDay === day;
    if (isOver && (!firstOver || isNewer(firstOver, move))) {
      firstOver = move;
    }
  }
  const over = firstOver;
  const movesBefore = over ? moves.filter((move) => isNewer(over, move)) : moves;
  return { ...withHistory(task, movesBefore), state: stateOn(task, day, now) };
}

/** How a task stands on the list of `day`, which it is planned for or was carried over from. */
function stateOn(task: Pick<Task, "day" | "doneOn">, day: Day, now: Date): DayTask["state"] {
  if (task.day === day) {
    return task.doneOn === null ? "open" : "done";
  }
  return task.doneOn === null && isDayOpen(day, now) ? "open" : "moved";
}

/** Whether an edit gives a task another day, or takes its day away. */
export function changesDay(
  task: Pick<Task, "day">,
  edit: EditTask,
): edit is EditTask & Pick<Task, "day"> {
  return edit.day !== undefined && edit.day !== task.day;
}

/** The task move that an edit made at `now` adds, or nothing when the task doesn't leave a day. */
export function moveByHand(
  task: Pick<Task, "day">,
  edit: EditTask,
  now: Date,
): Pick<TaskMove, "fromDay" | "toDay" | "reason" | "movedAt"> | undefined {
  if (task.day === null || !changesDay(task, edit)) {
    return undefined;
  }
  return { fromDay: task.day, toDay: edit.day, reason: "by_hand", movedAt: now.toISOString() };
}

/** The task move that a carry-over at `now` adds for each task left unfinished on a day. */
export function moveByCarryOver(
  day: Day,
  now: Date,
): Pick<TaskMove, "fromDay" | "toDay" | "reason" | "movedAt"> {
  const movedAt = now.toISOString();
  return { fromDay: day, toDay: dayAfter(day), reason: "carry_over", movedAt };
}

/** Whether a task move is the one that a carry-over made from a day. */
function isCarriedFrom(move: TaskMove, day: Day): boolean {
  return move.reason === "carry_over" && move.fromDay === day;
}

/**
 * A task's first carry-over from a day and each of its moves made after it, or
 * none when it was never carried over from that day. The moves are the task's
 * own, in any order.
 */
export function movesSinceCarriedOver(moves: TaskMove[], day: Day): TaskMove[] {
  const [first] = moves
    .filter((move) => isCarriedFrom(move, day))
    .sort((a, b) => (isNewer(a, b) ? 1 : -1));
  return first ? moves.filter((move) => !isNewer(first, move)) : [];
}

/**
 * Refuses a task that isn't on a day's list. The list has the day's own tasks
 * and those carried over from it. No day sent, which is `null`, is never refused.
 */
export function refuseTaskNotOnDay(
  task: Pick<Task, "day">,
  moves: TaskMove[],
  day: Day | null,
): void {
  if (day === null || task.day === day || moves.some((move) => isCarriedFrom(move, day))) {
    return;
  }
  throw new ConflictError("That task isn't on that day's list.", "task_not_on_day");
}

/**
 * Refuses a day that is frozen at `now`, for a write that puts a task on it, takes
 * one off it, reorders it, or completes or reopens a task on its list. No day,
 * which is `null`, is never frozen.
 */
export function refuseFrozenDay(day: Day | null, now: Date): void {
  if (day !== null && !isDayOpen(day, now)) {
    throw new ConflictError("That day is frozen.", "day_frozen");
  }
}

/** Refuses a new order for a day unless it has exactly the day's tasks, each of them once. */
export function refuseChangedDay(tasks: Pick<Task, "id">[], taskIds: number[]): void {
  const sent = new Set(taskIds);
  if (taskIds.length !== tasks.length || !tasks.every((task) => sent.has(task.id))) {
    throw new ConflictError(
      "The tasks of that day have changed. Load them again.",
      "day_tasks_changed",
    );
  }
}
