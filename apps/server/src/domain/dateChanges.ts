import { type Day, type DeliverableDateChange, dayOf, type GoalDateChange } from "@enzo/shared";

/** One time that the target date of a goal or the due date of a deliverable was changed. */
export type DateChange = Pick<
  GoalDateChange | DeliverableDateChange,
  "oldDate" | "newDate" | "changedAt"
>;

/**
 * The date that a goal or a deliverable had as a day began. `dateChanges` has every
 * change of it, oldest first, also those made later, and `current` is the one it has now.
 */
export function dateAtStartOf(day: Day, dateChanges: readonly DateChange[], current: Day): Day {
  // Days written as YYYY-MM-DD sort as text.
  const last = dateChanges.findLast(({ changedAt }) => dayOf(new Date(changedAt)) < day);
  return last?.newDate ?? dateChanges[0]?.oldDate ?? current;
}
