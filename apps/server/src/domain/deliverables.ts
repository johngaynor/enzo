import {
  type Day,
  type Deliverable,
  type DeliverableState,
  type DeliverableWithState,
  dayOf,
} from "@enzo/shared";

/** How a deliverable stands on the local day of `now`. It isn't overdue yet on its due date. */
export function deliverableState(
  deliverable: Pick<Deliverable, "startDate" | "dueDate" | "finishedOn">,
  now: Date,
): DeliverableState {
  if (deliverable.finishedOn !== null) {
    return "finished";
  }
  // Days written as YYYY-MM-DD sort as text.
  const today = dayOf(now);
  if (today > deliverable.dueDate) {
    return "overdue";
  }
  return today < deliverable.startDate ? "upcoming" : "in_progress";
}

/** The day to record when a deliverable is finished at `now`. One finished already keeps its first. */
export function dayFinished(deliverable: Pick<Deliverable, "finishedOn">, now: Date): Day {
  return deliverable.finishedOn ?? dayOf(now);
}

/** A deliverable with its state, and whether it is due later than its goal's target date. */
export function withState(
  deliverable: Deliverable,
  goalTargetDate: Day,
  now: Date,
): DeliverableWithState {
  return {
    ...deliverable,
    state: deliverableState(deliverable, now),
    dueAfterGoalTarget: deliverable.dueDate > goalTargetDate,
  };
}
