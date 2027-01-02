import type { EditStressRating, NewStressRating, StressRating } from "@enzo/shared";
import { and, asc, desc, eq, gte, inArray, lt } from "drizzle-orm";
import type { ContributorOfRating } from "../domain/stressRatings.ts";
import type { Queryable } from "./open.ts";
import { stressContributors, stressRatingContributors, stressRatings } from "./schema.ts";

const SIDES = ["adding", "relieving"] as const;

/** Saves a new rating with its contributors, made at a moment, and gives back its row. */
export function addStressRating(
  db: Queryable,
  rating: NewStressRating,
  ratedAt: string,
): StressRating {
  const { level, note } = rating;
  const added = db.insert(stressRatings).values({ level, note, ratedAt }).returning().get();
  addContributors(db, added.id, rating);
  return added;
}

export function findStressRating(db: Queryable, id: number): StressRating | undefined {
  return db.select().from(stressRatings).where(eq(stressRatings.id, id)).get();
}

/**
 * Saves the fields that an edit has, and leaves the others as they are. A side that it
 * has replaces the saved one.
 */
export function updateStressRating(db: Queryable, id: number, edit: EditStressRating): void {
  const { level, note } = edit;
  // Drizzle leaves out a field that is undefined, and throws when none is left.
  if (level !== undefined || note !== undefined) {
    db.update(stressRatings).set({ level, note }).where(eq(stressRatings.id, id)).run();
  }
  // Both sides go before either is added, so that a contributor can change sides.
  const sent = SIDES.filter((side) => edit[side] !== undefined);
  db.delete(stressRatingContributors)
    .where(
      and(eq(stressRatingContributors.ratingId, id), inArray(stressRatingContributors.side, sent)),
    )
    .run();
  addContributors(db, id, edit);
}

function addContributors(
  db: Queryable,
  ratingId: number,
  sides: Pick<EditStressRating, "adding" | "relieving">,
): void {
  const links = SIDES.flatMap((side) =>
    (sides[side] ?? []).map((contributorId) => ({ ratingId, contributorId, side })),
  );
  // Drizzle refuses to insert no rows.
  if (links.length > 0) {
    db.insert(stressRatingContributors).values(links).run();
  }
}

/** Deletes a rating with its links to contributors, and says whether there was one. */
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

/** The contributors that some ratings named, also removed ones, by the contributor's id. */
export function listContributorsOf(
  db: Queryable,
  ratings: readonly Pick<StressRating, "id">[],
): ContributorOfRating[] {
  const ids = ratings.map(({ id }) => id);
  return db
    .select({
      id: stressContributors.id,
      name: stressContributors.name,
      ratingId: stressRatingContributors.ratingId,
      side: stressRatingContributors.side,
    })
    .from(stressRatingContributors)
    .innerJoin(
      stressContributors,
      eq(stressRatingContributors.contributorId, stressContributors.id),
    )
    .where(inArray(stressRatingContributors.ratingId, ids))
    .orderBy(asc(stressContributors.id))
    .all();
}
