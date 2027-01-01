import { type Day, dayOf, type Task, type TaskMove, type TaskWithHistory } from "@enzo/shared";

/** The day to record when a task is completed at `now`. One done already keeps its first. */
export function dayCompleted(task: Pick<Task, "doneOn">, now: Date): Day {
  return task.doneOn ?? dayOf(now);
}

/** Whether `move` was made after `other`. Of two at the same moment, the one with the higher id was. */
function isNewer(move: TaskMove, other: TaskMove): boolean {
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
