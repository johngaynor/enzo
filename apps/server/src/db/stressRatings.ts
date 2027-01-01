import type { EditStressRating, NewStressRating, StressRating } from "@enzo/shared";
import { and, desc, eq, gte, lt } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { stressRatings } from "./schema.ts";

/** Saves a new rating, made at a moment, and gives back its row. */
export function addStressRating(
  db: Queryable,
  rating: NewStressRating,
  ratedAt: string,
): StressRating {
  const { level, note } = rating;
  return db.insert(stressRatings).values({ level, note, ratedAt }).returning().get();
}

export function findStressRating(db: Queryable, id: number): StressRating | undefined {
  return db.select().from(stressRatings).where(eq(stressRatings.id, id)).get();
}

/** Saves the fields that an edit has, and leaves the others as they are. */
export function updateStressRating(db: Queryable, id: number, edit: EditStressRating): void {
  const { level, note } = edit;
  // Drizzle leaves out a field that is undefined, and throws when none is left.
  if (level === undefined && note === undefined) {
    return;
  }
  db.update(stressRatings).set({ level, note }).where(eq(stressRatings.id, id)).run();
}

/** Deletes a rating, and says whether there was one. */
export function deleteStressRating(db: Queryable, id: number): boolean {
  return db.delete(stressRatings).where(eq(stressRatings.id, id)).run().changes > 0;
}

/** The ratings made from one moment until just before another, newest first and then the higher id first. */
export function listStressRatings(db: Queryable, from: string, until: string): StressRating[] {
  return db
    .select()
    .from(stressRatings)
    .where(and(gte(stressRatings.ratedAt, from), lt(stressRatings.ratedAt, until)))
    .orderBy(desc(stressRatings.ratedAt), desc(stressRatings.id))
    .all();
}
