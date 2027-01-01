import type { Day, EditTask, NewTask, Task, TaskMove } from "@enzo/shared";
import {
  and,
  asc,
  eq,
  getTableColumns,
  inArray,
  isNull,
  lt,
  max,
  min,
  or,
  type SQL,
} from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { taskMoves, tasks } from "./schema.ts";

/** A task's row, with every one of its task moves. */
export type TaskAndMoves = { task: Task; moves: TaskMove[] };

/** The tasks of one day, or the unplanned ones for `null`. */
function inList(day: Day | null): SQL {
  return day === null ? isNull(tasks.day) : eq(tasks.day, day);
}

/** The position after the last task of a day, or after the last unplanned one for `null`. */
export function nextPosition(db: Queryable, day: Day | null): number {
  const last = db
    .select({ position: max(tasks.position) })
    .from(tasks)
    .where(inList(day))
    .get();
  return (last?.position ?? -1) + 1;
}

/** The earliest day before a given one that has an unfinished task, or undefined when none has. */
export function earliestUnfinishedDay(db: Queryable, before: Day): Day | undefined {
  const earliest = db
    .select({ day: min(tasks.day) })
    .from(tasks)
    .where(and(isNull(tasks.doneOn), lt(tasks.day, before)))
    .get();
  return earliest?.day ?? undefined;
}

/** Saves a new task, last in its day or last among the unplanned ones, and gives back its row. */
export function addTask(db: Queryable, task: NewTask): Task {
  const { title, day = null, deliverableId } = task;
  const position = nextPosition(db, day);
  return db.insert(tasks).values({ title, day, deliverableId, position }).returning().get();
}

/** Saves the fields that an edit has, and the position when one is given, and leaves the others as they are. */
export function updateTask(db: Queryable, id: number, edit: EditTask, position?: number): void {
  const { title, day, deliverableId } = edit;
  const fields = { title, day, deliverableId, position };
  // Drizzle leaves out a field that is undefined, and throws when none is left.
  if (Object.values(fields).every((value) => value === undefined)) {
    return;
  }
  db.update(tasks).set(fields).where(eq(tasks.id, id)).run();
}

/** Saves one move of a task from one day to another. */
export function addTaskMove(
  db: Queryable,
  taskId: number,
  move: Pick<TaskMove, "fromDay" | "toDay" | "reason" | "movedAt">,
): void {
  const { fromDay, toDay, reason, movedAt } = move;
  db.insert(taskMoves).values({ taskId, fromDay, toDay, reason, movedAt }).run();
}

/** Deletes the task moves with these ids. */
export function deleteTaskMoves(db: Queryable, ids: number[]): void {
  db.delete(taskMoves).where(inArray(taskMoves.id, ids)).run();
}

/** Saves the day a task counts as done for, or `null` for one that isn't done. */
export function saveTaskDoneOn(db: Queryable, id: number, doneOn: Day | null): void {
  db.update(tasks).set({ doneOn }).where(eq(tasks.id, id)).run();
}

/** Saves a task's place within its day. */
export function saveTaskPosition(db: Queryable, id: number, position: number): void {
  db.update(tasks).set({ position }).where(eq(tasks.id, id)).run();
}

const BY_POSITION = [asc(tasks.position), asc(tasks.id)];
// SQLite sorts an empty day before every other, so whether it is empty goes first.
const BY_DAY = [asc(isNull(tasks.day)), asc(tasks.day), ...BY_POSITION];

/**
 * The tasks that fit a condition on `tasks`. Unless another order is given, those
 * with a day go first, by day, and then the unplanned ones. Within a day, and
 * among the unplanned ones, they go by position and then id.
 */
function selectWithMoves(db: Queryable, condition: SQL | undefined, order = BY_DAY) {
  const found: TaskAndMoves[] = db
    .select()
    .from(tasks)
    .where(condition)
    .orderBy(...order)
    .all()
    .map((task) => ({ task, moves: [] }));
  const byId = new Map(found.map((each) => [each.task.id, each]));
  const moves = db
    .select(getTableColumns(taskMoves))
    .from(taskMoves)
    .innerJoin(tasks, eq(taskMoves.taskId, tasks.id))
    .where(condition)
    .all();
  for (const move of moves) {
    byId.get(move.taskId)?.moves.push(move);
  }
  return found;
}

export function findTask(db: Queryable, id: number): TaskAndMoves | undefined {
  return selectWithMoves(db, eq(tasks.id, id))[0];
}

/** Every task of a day, done ones too, or every unplanned one for `null`, by position and then id. */
export function listTasks(db: Queryable, day: Day | null): TaskAndMoves[] {
  return selectWithMoves(db, inList(day));
}

/**
 * Every task planned for a day or carried over from it, each of them once, by
 * position and then id, whichever day it is on now.
 */
export function listTasksSeenOn(db: Queryable, day: Day): TaskAndMoves[] {
  const carriedOver = db
    .select({ taskId: taskMoves.taskId })
    .from(taskMoves)
    .where(and(eq(taskMoves.fromDay, day), eq(taskMoves.reason, "carry_over")));
  return selectWithMoves(db, or(inList(day), inArray(tasks.id, carriedOver)), BY_POSITION);
}

/**
 * Every task planned for a day, done for it or ever moved from it, each of them
 * once, by position and then id, whichever day it is on now.
 */
export function listTasksLinkedTo(db: Queryable, day: Day): TaskAndMoves[] {
  const moved = db
    .select({ taskId: taskMoves.taskId })
    .from(taskMoves)
    .where(eq(taskMoves.fromDay, day));
  const isLinked = or(inList(day), eq(tasks.doneOn, day), inArray(tasks.id, moved));
  return selectWithMoves(db, isLinked, BY_POSITION);
}

/** Every task of a deliverable, done ones too: those with a day first, and then the unplanned ones. */
export function listDeliverableTasks(db: Queryable, deliverableId: number): TaskAndMoves[] {
  return selectWithMoves(db, eq(tasks.deliverableId, deliverableId));
}

/**
 * Deletes a task, and says whether there was one. The foreign key deletes its
 * task moves with it. The other tasks keep their positions, since a gap does no
 * harm.
 */
export function deleteTask(db: Queryable, id: number): boolean {
  return db.delete(tasks).where(eq(tasks.id, id)).run().changes > 0;
}
