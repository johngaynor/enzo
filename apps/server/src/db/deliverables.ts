import type {
  Day,
  Deliverable,
  DeliverableDateChange,
  EditDeliverable,
  NewDeliverable,
} from "@enzo/shared";
import { asc, eq, inArray } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { deliverableDateChanges, deliverables, goals } from "./schema.ts";

/** A deliverable's row, with the target date of its goal. */
export type DeliverableAndTarget = { deliverable: Deliverable; goalTargetDate: Day };

/** A deliverable's row, with every one of its due date changes. */
export type DeliverableAndDateChanges = {
  deliverable: Deliverable;
  dateChanges: DeliverableDateChange[];
};

/** Saves a new deliverable and gives back its row. */
export function addDeliverable(db: Queryable, deliverable: NewDeliverable): Deliverable {
  const { title, goalId, startDate, dueDate, notes } = deliverable;
  return db
    .insert(deliverables)
    .values({ title, goalId, startDate, dueDate, notes })
    .returning()
    .get();
}

/** Saves the fields that an edit has and leaves the others as they are. */
export function updateDeliverable(db: Queryable, id: number, edit: EditDeliverable): void {
  const { title, goalId, startDate, dueDate, notes } = edit;
  const fields = { title, goalId, startDate, dueDate, notes };
  // Drizzle leaves out a field that is undefined, and throws when none is left.
  if (Object.values(fields).every((value) => value === undefined)) {
    return;
  }
  db.update(deliverables).set(fields).where(eq(deliverables.id, id)).run();
}

/** Saves one change of a deliverable's due date. */
export function addDeliverableDateChange(
  db: Queryable,
  deliverableId: number,
  change: Pick<DeliverableDateChange, "oldDate" | "newDate" | "changedAt">,
): void {
  const { oldDate, newDate, changedAt } = change;
  db.insert(deliverableDateChanges).values({ deliverableId, oldDate, newDate, changedAt }).run();
}

/** Every change of a deliverable's due date, oldest first. */
export function listDeliverableDateChanges(
  db: Queryable,
  deliverableId: number,
): DeliverableDateChange[] {
  return db
    .select()
    .from(deliverableDateChanges)
    .where(eq(deliverableDateChanges.deliverableId, deliverableId))
    .orderBy(asc(deliverableDateChanges.changedAt), asc(deliverableDateChanges.id))
    .all();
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

/** Every deliverable by start date and then id, each with its due date changes, oldest first. */
export function listDeliverablesWithDateChanges(db: Queryable): DeliverableAndDateChanges[] {
  const found: DeliverableAndDateChanges[] = db
    .select()
    .from(deliverables)
    .orderBy(asc(deliverables.startDate), asc(deliverables.id))
    .all()
    .map((deliverable) => ({ deliverable, dateChanges: [] }));
  const byId = new Map(found.map((each) => [each.deliverable.id, each]));
  const changes = db
    .select()
    .from(deliverableDateChanges)
    .orderBy(asc(deliverableDateChanges.changedAt), asc(deliverableDateChanges.id))
    .all();
  for (const change of changes) {
    byId.get(change.deliverableId)?.dateChanges.push(change);
  }
  return found;
}

/** The titles of the deliverables with these ids, in no set order. */
export function listDeliverableTitles(db: Queryable, ids: number[]) {
  return db
    .select({ id: deliverables.id, title: deliverables.title })
    .from(deliverables)
    .where(inArray(deliverables.id, ids))
    .all();
}

/** Every deliverable finished on a day, with its goal, by start date and then id. */
export function listDeliverablesFinishedOn(db: Queryable, day: Day) {
  return db
    .select({
      id: deliverables.id,
      title: deliverables.title,
      dueDate: deliverables.dueDate,
      goal: { id: goals.id, title: goals.title },
    })
    .from(deliverables)
    .innerJoin(goals, eq(deliverables.goalId, goals.id))
    .where(eq(deliverables.finishedOn, day))
    .orderBy(asc(deliverables.startDate), asc(deliverables.id))
    .all();
}
