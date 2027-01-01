import { type Day, dayOf } from "@enzo/shared";

/** One time that the target date of a goal or the due date of a deliverable was changed. */
export type DateChange = { oldDate: Day; newDate: Day; changedAt: string };

/** The local day on which a date was changed. */
export function dayChanged(change: DateChange): Day {
  return dayOf(new Date(change.changedAt));
}

/**
 * What a date was as a day began. `date` is what it is now, and `dateChanges` has every
 * change of it, oldest first, also those made on that day or later.
 */
export function dateAtStartOf(date: Day, dateChanges: readonly DateChange[], day: Day): Day {
  // Days written as YYYY-MM-DD sort as text.
  const last = dateChanges.findLast((change) => dayChanged(change) < day);
  return last?.newDate ?? dateChanges[0]?.oldDate ?? date;
}
