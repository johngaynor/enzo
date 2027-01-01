import type { Day, EditGoal, Goal, GoalDateChange, NewGoal } from "@enzo/shared";
import { asc, eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { goalDateChanges, goals } from "./schema.ts";

/** A goal's row, with every one of its target date changes. */
export type GoalAndDateChanges = { goal: Goal; dateChanges: GoalDateChange[] };

/** Saves a new goal and gives back its row. */
export function addGoal(db: Queryable, goal: NewGoal): Goal {
  const { title, why, targetDate } = goal;
  return db.insert(goals).values({ title, why, targetDate }).returning().get();
}

export function findGoal(db: Queryable, id: number): Goal | undefined {
  return db.select().from(goals).where(eq(goals.id, id)).get();
}

/** Every goal, by target date and then id. */
export function listGoals(db: Queryable): Goal[] {
  return db.select().from(goals).orderBy(asc(goals.targetDate), asc(goals.id)).all();
}

/** Every goal, by target date and then id, each with its target date changes, oldest first. */
export function listGoalsWithDateChanges(db: Queryable): GoalAndDateChanges[] {
  const found: GoalAndDateChanges[] = listGoals(db).map((goal) => ({ goal, dateChanges: [] }));
  const byId = new Map(found.map((each) => [each.goal.id, each]));
  const changes = db
    .select()
    .from(goalDateChanges)
    .orderBy(asc(goalDateChanges.changedAt), asc(goalDateChanges.id))
    .all();
  for (const change of changes) {
    byId.get(change.goalId)?.dateChanges.push(change);
  }
  return found;
}

/** Saves the fields that an edit has and leaves the others as they are. */
export function updateGoal(db: Queryable, id: number, edit: EditGoal): void {
  const { title, why, targetDate } = edit;
  const fields = { title, why, targetDate };
  // Drizzle leaves out a field that is undefined, and throws when none is left.
  if (Object.values(fields).every((value) => value === undefined)) {
    return;
  }
  db.update(goals).set(fields).where(eq(goals.id, id)).run();
}

/** Saves one change of a goal's target date. */
export function addGoalDateChange(
  db: Queryable,
  goalId: number,
  change: Pick<GoalDateChange, "oldDate" | "newDate" | "changedAt">,
): void {
  const { oldDate, newDate, changedAt } = change;
  db.insert(goalDateChanges).values({ goalId, oldDate, newDate, changedAt }).run();
}

/** Every change of a goal's target date, oldest first. */
export function listGoalDateChanges(db: Queryable, goalId: number): GoalDateChange[] {
  return db
    .select()
    .from(goalDateChanges)
    .where(eq(goalDateChanges.goalId, goalId))
    .orderBy(asc(goalDateChanges.changedAt), asc(goalDateChanges.id))
    .all();
}

/** Saves the moment a goal was dropped, or `null` for a goal that isn't. */
export function saveGoalDroppedAt(db: Queryable, id: number, droppedAt: string | null): void {
  db.update(goals).set({ droppedAt }).where(eq(goals.id, id)).run();
}

/** Saves the day a goal was achieved, or `null` for a goal that isn't. */
export function saveGoalAchievedOn(db: Queryable, id: number, achievedOn: Day | null): void {
  db.update(goals).set({ achievedOn }).where(eq(goals.id, id)).run();
}

/**
 * Deletes a goal, and says whether there was one. The foreign keys delete its
 * deliverables with it, and leave their tasks with no deliverable.
 */
export function deleteGoal(db: Queryable, id: number): boolean {
  return db.delete(goals).where(eq(goals.id, id)).run().changes > 0;
}
