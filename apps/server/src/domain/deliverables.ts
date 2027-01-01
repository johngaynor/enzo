import {
  type Day,
  type Deliverable,
  type DeliverableDateChange,
  type DeliverableState,
  type DeliverableWithState,
  DUE_BEFORE_START,
  dayAfter,
  dayBefore,
  dayOf,
  daysIn,
  type EditDeliverable,
  isDueOnOrAfterStart,
  type Period,
  type WeeklySnapshotContent,
} from "@enzo/shared";
import { type DateChange, dateAtStartOf } from "./dateChanges.ts";
import { ConflictError } from "./errors.ts";

type Slip = WeeklySnapshotContent["deliverablesSlipped"][number];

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

/** The local day on which a due date was changed. */
function dayChanged(change: DeliverableDateChange): Day {
  return dayOf(new Date(change.changedAt));
}

/**
 * A deliverable as it stood when a day began, with the due date it had then and not
 * finished if that came later. `dateChanges` has every change of its due date, oldest
 * first. Its other fields have no history, so they are as they are now.
 */
export function deliverableAtStartOf<D extends Pick<Deliverable, "dueDate" | "finishedOn">>(
  deliverable: D,
  dateChanges: readonly DateChange[],
  day: Day,
): D {
  const { dueDate, finishedOn } = deliverable;
  return {
    ...deliverable,
    dueDate: dateAtStartOf(day, dateChanges, dueDate),
    // Days written as YYYY-MM-DD sort as text.
    finishedOn: finishedOn !== null && finishedOn < day ? finishedOn : null,
  };
}

/**
 * The due date that a deliverable had as a period began, and the one it had as it ended,
 * or has now in a period in progress. `null` when they are the same, as for one that was
 * moved and put back. `dateChanges` is as for `deliverableAtStartOf`.
 */
export function dueDateMovedIn(
  deliverable: Pick<Deliverable, "dueDate">,
  dateChanges: readonly DateChange[],
  period: Period,
): { from: Day; to: Day } | null {
  const from = dateAtStartOf(period.firstDay, dateChanges, deliverable.dueDate);
  const to = dateAtStartOf(dayAfter(period.lastDay), dateChanges, deliverable.dueDate);
  return from === to ? null : { from, to };
}

/**
 * How a deliverable slipped in a week, up to `today`, or undefined when it didn't.
 * `dateChanges` has every change of its due date, oldest first, also those made
 * after the week, so that what is changed later leaves the week as it was.
 */
export function slipOf(
  deliverable: Pick<Deliverable, "id" | "title" | "dueDate" | "finishedOn">,
  dateChanges: DeliverableDateChange[],
  week: Period,
  today: Day,
): Slip | undefined {
  const { id, title, dueDate, finishedOn } = deliverable;
  const dueAtStartOf = (day: Day): Day => dateAtStartOf(day, dateChanges, dueDate);
  const isOverdueOn = (day: Day): boolean => {
    // Days written as YYYY-MM-DD sort as text.
    if (finishedOn !== null && finishedOn < day) {
      return false;
    }
    const changedTo = dateChanges
      .filter((change) => dayChanged(change) === day)
      .map(({ newDate }) => newDate);
    return [dueAtStartOf(day), ...changedTo].some((due) => due < day);
  };

  const moved = dueDateMovedIn(deliverable, dateChanges, week);
  const dueDateMoved = moved && moved.to > moved.from ? moved : null;
  const becameOverdueOn =
    daysIn(week).findLast(
      (day) => day <= today && isOverdueOn(day) && !isOverdueOn(dayBefore(day)),
    ) ?? null;
  return dueDateMoved || becameOverdueOn ? { id, title, dueDateMoved, becameOverdueOn } : undefined;
}

/**
 * A deliverable with its state, whether it is due later than its goal's target
 * date, and the day it was due before its due date last changed. `dateChanges`
 * has every change of its due date, oldest first.
 */
export function withState(
  deliverable: Deliverable,
  goalTargetDate: Day,
  dateChanges: DeliverableDateChange[],
  now: Date,
): DeliverableWithState {
  return {
    ...deliverable,
    state: deliverableState(deliverable, now),
    dueAfterGoalTarget: deliverable.dueDate > goalTargetDate,
    movedFrom: dateChanges.at(-1)?.oldDate ?? null,
  };
}
