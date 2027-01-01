import {
  type Day,
  type Deliverable,
  type DeliverableDateChange,
  type DeliverableState,
  type DeliverableWithState,
  DUE_BEFORE_START,
  dayOf,
  type EditDeliverable,
  isDueOnOrAfterStart,
} from "@enzo/shared";
import { ConflictError } from "./errors.ts";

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

/** What an edit made at `now` adds to a deliverable's history, or nothing when its due date stays the same. */
export function dueDateChange(
  deliverable: Pick<Deliverable, "dueDate">,
  edit: EditDeliverable,
  now: Date,
): Pick<DeliverableDateChange, "oldDate" | "newDate" | "changedAt"> | undefined {
  if (edit.dueDate === undefined || edit.dueDate === deliverable.dueDate) {
    return undefined;
  }
  return { oldDate: deliverable.dueDate, newDate: edit.dueDate, changedAt: now.toISOString() };
}

/** Refuses an edit that would leave a deliverable due before it starts, also when it sends only one of the dates. */
export function refuseDueBeforeStart(
  deliverable: Pick<Deliverable, "startDate" | "dueDate">,
  edit: EditDeliverable,
): void {
  const startDate = edit.startDate ?? deliverable.startDate;
  const dueDate = edit.dueDate ?? deliverable.dueDate;
  if (!isDueOnOrAfterStart({ startDate, dueDate })) {
    throw new ConflictError(DUE_BEFORE_START, "due_before_start");
  }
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
