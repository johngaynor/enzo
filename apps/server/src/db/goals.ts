import type { Day, Goal, NewGoal } from "@enzo/shared";
import { asc, eq } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { goals } from "./schema.ts";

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
