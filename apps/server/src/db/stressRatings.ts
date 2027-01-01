import type { NewStressRating, StressRating } from "@enzo/shared";
import { and, desc, gte, lt } from "drizzle-orm";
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

/** The ratings made from one moment until just before another, newest first and then the higher id first. */
export function listStressRatings(db: Queryable, from: string, until: string): StressRating[] {
  return db
    .select()
    .from(stressRatings)
    .where(and(gte(stressRatings.ratedAt, from), lt(stressRatings.ratedAt, until)))
    .orderBy(desc(stressRatings.ratedAt), desc(stressRatings.id))
    .all();
}
