import type { HoursTarget } from "@enzo/shared";
import { asc } from "drizzle-orm";
import type { Queryable } from "./open.ts";
import { hoursTargets } from "./schema.ts";

/**
 * Saves the hours target that applies from a day on, replacing one that is there
 * for the same day, and gives back its row.
 */
export function saveHoursTarget(
  db: Queryable,
  target: Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">,
): HoursTarget {
  const { hoursPerWeek, appliesFrom } = target;
  return db
    .insert(hoursTargets)
    .values({ hoursPerWeek, appliesFrom })
    .onConflictDoUpdate({ target: hoursTargets.appliesFrom, set: { hoursPerWeek } })
    .returning()
    .get();
}

/** Every hours target, by the day it applies from. */
export function listHoursTargets(db: Queryable): HoursTarget[] {
  return db.select().from(hoursTargets).orderBy(asc(hoursTargets.appliesFrom)).all();
}
