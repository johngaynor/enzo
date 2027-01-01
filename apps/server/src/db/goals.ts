import type { Goal, NewGoal } from "@enzo/shared";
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
