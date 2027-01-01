import type { Day, Deliverable, NewDeliverable } from "@enzo/shared";
import { asc, eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { deliverables, goals } from "./schema.ts";

/** A deliverable's row, with the target date of its goal. */
export type DeliverableAndTarget = { deliverable: Deliverable; goalTargetDate: Day };

/** Saves a new deliverable and gives back its row. */
export function addDeliverable(db: Queryable, deliverable: NewDeliverable): Deliverable {
  const { title, goalId, startDate, dueDate, notes } = deliverable;
  return db
    .insert(deliverables)
    .values({ title, goalId, startDate, dueDate, notes })
    .returning()
    .get();
}

/** Saves the day a deliverable was finished, or `null` for one that isn't. */
export function saveDeliverableFinishedOn(db: Queryable, id: number, finishedOn: Day | null): void {
  db.update(deliverables).set({ finishedOn }).where(eq(deliverables.id, id)).run();
}

/**
 * Deletes a deliverable. The foreign keys delete its due date changes with it,
 * and leave its tasks with no deliverable.
 */
export function deleteDeliverable(db: Queryable, id: number): void {
  db.delete(deliverables).where(eq(deliverables.id, id)).run();
}

function selectWithTarget(db: Queryable) {
  return db
    .select({ deliverable: deliverables, goalTargetDate: goals.targetDate })
    .from(deliverables)
    .innerJoin(goals, eq(deliverables.goalId, goals.id));
}

export function findDeliverable(db: Queryable, id: number): DeliverableAndTarget | undefined {
  return selectWithTarget(db).where(eq(deliverables.id, id)).get();
}

/** Every deliverable, or only those of one goal, by start date and then id. */
export function listDeliverables(db: Queryable, goalId?: number): DeliverableAndTarget[] {
  return selectWithTarget(db)
    .where(goalId === undefined ? undefined : eq(deliverables.goalId, goalId))
    .orderBy(asc(deliverables.startDate), asc(deliverables.id))
    .all();
}
