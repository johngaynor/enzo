import {
  type DailySnapshotContent,
  type Day,
  dayOf,
  isDayOpen,
  type Task,
  type TaskMove,
} from "@enzo/shared";
import { NotFoundError } from "./errors.ts";
import { isNewer } from "./tasks.ts";

type DailyTask = DailySnapshotContent["tasks"][number];

/** Refuses a day that hasn't come yet at `now`, and one that is frozen. */
export function refuseDayWithoutSnapshot(day: Day, now: Date): void {
  // A day to come counts as open. Days written as YYYY-MM-DD sort as text.
  if (day > dayOf(now) || !isDayOpen(day, now)) {
    throw new NotFoundError("There is no snapshot of that day.");
  }
}

/**
 * The last time a task left a day, or undefined when it never did. A move by
 * hand made before the day came doesn't count, since the task was no longer
 * planned for the day by then.
 */
function lastMoveFrom(moves: TaskMove[], day: Day): TaskMove | undefined {
  let last: TaskMove | undefined;
  for (const move of moves) {
    const counts =
      move.fromDay === day &&
      (move.reason === "carry_over" || dayOf(new Date(move.movedAt)) >= day);
    if (counts && (!last || isNewer(move, last))) {
      last = move;
    }
  }
  return last;
}

/** How a task stood on a day, or undefined when it doesn't count for the day. */
function standingOn(
  task: Task,
  moves: TaskMove[],
  day: Day,
): Pick<DailyTask, "state" | "toDay"> | undefined {
  if (task.doneOn === day) {
    return { state: "done", toDay: null };
  }
  if (task.doneOn !== null && task.doneOn < day) {
    return undefined;
  }
  if (task.doneOn === null && task.day === day) {
    return { state: "open", toDay: null };
  }
  const last = lastMoveFrom(moves, day);
  if (!last) {
    return undefined;
  }
  const state = last.reason === "carry_over" ? "carried_over" : "moved_by_hand";
  return { state, toDay: last.toDay };
}

/**
 * What the daily snapshot of a day shows. Tasks that don't count for the day are
 * left out, and the others keep the order they are given in. `deliverables` has
 * those of the tasks.
 */
export function dailyContent(
  day: Day,
  found: { task: Task; moves: TaskMove[] }[],
  deliverables: { id: number; title: string }[],
  deliverablesFinished: DailySnapshotContent["deliverablesFinished"],
): DailySnapshotContent {
  const byId = new Map(deliverables.map((deliverable) => [deliverable.id, deliverable]));
  const tasks: DailyTask[] = [];
  for (const { task, moves } of found) {
    const standing = standingOn(task, moves, day);
    if (standing) {
      const { id, title, deliverableId } = task;
      const deliverable = deliverableId === null ? null : (byId.get(deliverableId) ?? null);
      tasks.push({ id, title, deliverable, ...standing });
    }
  }
  const count = (state: DailyTask["state"]) => tasks.filter((task) => task.state === state).length;
  return {
    counts: {
      planned: tasks.length,
      done: count("done"),
      carriedOver: count("carried_over"),
      movedByHand: count("moved_by_hand"),
      deliverablesFinished: deliverablesFinished.length,
    },
    tasks,
    deliverablesFinished,
  };
}
