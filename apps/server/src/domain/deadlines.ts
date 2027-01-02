import { type Deliverable, dayOf, periodOf } from "@enzo/shared";
import { deliverableState } from "./deliverables.ts";

/** Unfinished deliverables by when they are due, each group with the earliest first. */
export type Deadlines<D> = {
  overdue: D[];
  /** Due from today to Sunday. */
  thisWeek: D[];
  later: D[];
  /** The first that isn't overdue, which is in its group too. */
  next: D | null;
};

/**
 * Groups unfinished deliverables by due date, as things stand at `now`. One that is due
 * today isn't overdue yet. Those due on the same day keep the order they are given in.
 */
export function groupDeadlines<D extends Pick<Deliverable, "startDate" | "dueDate" | "finishedOn">>(
  deliverables: readonly D[],
  now: Date,
): Deadlines<D> {
  const sunday = periodOf("weekly", dayOf(now)).lastDay;
  const groups: Omit<Deadlines<D>, "next"> = { overdue: [], thisWeek: [], later: [] };
  // Days written as YYYY-MM-DD sort as text.
  const byDueDate = deliverables.toSorted((a, b) =>
    a.dueDate === b.dueDate ? 0 : a.dueDate < b.dueDate ? -1 : 1,
  );
  for (const deliverable of byDueDate) {
    if (deliverableState(deliverable, now) === "overdue") {
      groups.overdue.push(deliverable);
    } else if (deliverable.dueDate <= sunday) {
      groups.thisWeek.push(deliverable);
    } else {
      groups.later.push(deliverable);
    }
  }
  return { ...groups, next: groups.thisWeek[0] ?? groups.later[0] ?? null };
}
