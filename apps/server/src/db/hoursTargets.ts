import type { HoursTarget } from "@enzo/shared";
import type { Queryable } from "./open.ts";
import { hoursTargets } from "./schema.ts";

/** Saves a new hours target, which applies from a day on, and gives back its row. */
export function addHoursTarget(
  db: Queryable,
  target: Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">,
): HoursTarget {
  const { hoursPerWeek, appliesFrom } = target;
  return db.insert(hoursTargets).values({ hoursPerWeek, appliesFrom }).returning().get();
}
