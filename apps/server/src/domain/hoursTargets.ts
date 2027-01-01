import { type Day, dayOf, type HoursTarget, type Period, periodOf } from "@enzo/shared";

/** The day that a change of the hours target applies from: the Monday of the week of `now`. */
export function targetAppliesFrom(now: Date): Day {
  return periodOf("weekly", dayOf(now)).firstDay;
}

/**
 * The hours to work that applied to a week: those of the newest target that
 * applies from its Monday or earlier, and `null` when there is none. The targets
 * can be in any order.
 */
export function targetOfWeek(
  targets: readonly Pick<HoursTarget, "hoursPerWeek" | "appliesFrom">[],
  week: Period,
): HoursTarget["hoursPerWeek"] {
  let newest: Pick<HoursTarget, "hoursPerWeek" | "appliesFrom"> | undefined;
  for (const target of targets) {
    // Days written as YYYY-MM-DD sort as text.
    const isInTime = target.appliesFrom <= week.firstDay;
    if (isInTime && (newest === undefined || target.appliesFrom > newest.appliesFrom)) {
      newest = target;
    }
  }
  return newest?.hoursPerWeek ?? null;
}
