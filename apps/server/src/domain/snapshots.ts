import {
  type DailySnapshotContent,
  type Day,
  type Deliverable,
  type DeliverableState,
  dayAfter,
  dayBefore,
  dayOf,
  type Goal,
  type GoalDateChange,
  type GoalStatus,
  type MonthlySnapshotContent,
  type Period,
  periodFreezesAt,
  periodOf,
  type QuarterlySnapshotContent,
  type Task,
  type TaskMove,
  type WeeklySnapshotContent,
} from "@enzo/shared";
import type { DateChange } from "./dateChanges.ts";
import { deliverableAtStartOf, deliverableState, dueDateMovedIn } from "./deliverables.ts";
import { NotFoundError } from "./errors.ts";
import { goalAtEndOf, goalPace, goalProgress, progressAtEndOf } from "./goals.ts";
import { isNewer } from "./tasks.ts";

type DailyTask = DailySnapshotContent["tasks"][number];

export function noSuchSnapshot(): NotFoundError {
  return new NotFoundError("There is no snapshot of that day.");
}

/** Refuses a day that hasn't come yet at `now`. */
export function refuseDayToCome(day: Day, now: Date): void {
  // Days written as YYYY-MM-DD sort as text.
  if (day > dayOf(now)) {
    throw noSuchSnapshot();
  }
}

export function noSuchWeeklySnapshot(): NotFoundError {
  return new NotFoundError("There is no snapshot of that week.");
}

/**
 * The week that a day is in, and whether it is frozen at `now`. Refuses a day of a
 * week that hasn't come yet.
 */
export function weekAsOf(day: Day, now: Date): { week: Period; isFrozen: boolean } {
  // Days written as YYYY-MM-DD sort as text. The week of a day that is refused isn't
  // worked out, since the last one there is has days that can't be written like that.
  if (day > periodOf("weekly", dayOf(now)).lastDay) {
    throw noSuchWeeklySnapshot();
  }
  const week = periodOf("weekly", day);
  return { week, isFrozen: isPeriodFrozen(week, now) };
}

export function noSuchQuarterlySnapshot(): NotFoundError {
  return new NotFoundError("There is no snapshot of that quarter.");
}

/**
 * The quarter that a day is in, and whether it is frozen at `now`. Refuses a day of a
 * quarter that hasn't come yet.
 */
export function quarterAsOf(day: Day, now: Date): { quarter: Period; isFrozen: boolean } {
  // Days written as YYYY-MM-DD sort as text. As in `weekAsOf`, the quarter of a day that
  // is refused isn't worked out, since the last one there is freezes in the year 10000.
  if (day > periodOf("quarterly", dayOf(now)).lastDay) {
    throw noSuchQuarterlySnapshot();
  }
  const quarter = periodOf("quarterly", day);
  return { quarter, isFrozen: isPeriodFrozen(quarter, now) };
}

export function noSuchMonthlySnapshot(): NotFoundError {
  return new NotFoundError("There is no snapshot of that month.");
}

/**
 * The month that a day is in, and whether it is frozen at `now`. Refuses a day of a
 * month that hasn't come yet.
 */
export function monthAsOf(day: Day, now: Date): { month: Period; isFrozen: boolean } {
  // Days written as YYYY-MM-DD sort as text. The month of a day that is refused isn't
  // worked out, since the last one there is ends at a day that has none after it.
  if (day > periodOf("monthly", dayOf(now)).lastDay) {
    throw noSuchMonthlySnapshot();
  }
  const month = periodOf("monthly", day);
  return { month, isFrozen: isPeriodFrozen(month, now) };
}

/** Whether a period can't change any more at `now`. One that hasn't come yet isn't frozen. */
export function isPeriodFrozen(period: Period, now: Date): boolean {
  return now.getTime() >= periodFreezesAt(period).getTime();
}

/**
 * The last time a task left a day, or undefined when it never did. A move by
 * hand made before the day came doesn't count, since the task was no longer
 * planned for the day by then.
 */
function lastMoveFrom(moves: TaskMove[], day: Day): TaskMove | undefined {
  let last: TaskMove | undefined;
  for (const move of moves) {
    const counts =
      move.fromDay === day &&
      (move.reason === "carry_over" || dayOf(new Date(move.movedAt)) >= day);
    if (counts && (!last || isNewer(move, last))) {
      last = move;
    }
  }
  return last;
}

/** How a task stood on a day, or undefined when it doesn't count for the day. */
function standingOn(
  task: Task,
  moves: TaskMove[],
  day: Day,
): Pick<DailyTask, "state" | "toDay"> | undefined {
  if (task.doneOn === day) {
    return { state: "done", toDay: null };
  }
  if (task.doneOn !== null && task.doneOn < day) {
    return undefined;
  }
  if (task.doneOn === null && task.day === day) {
    return { state: "open", toDay: null };
  }
  const last = lastMoveFrom(moves, day);
  if (!last) {
    return undefined;
  }
  const state = last.reason === "carry_over" ? "carried_over" : "moved_by_hand";
  return { state, toDay: last.toDay };
}

/**
 * What the daily snapshot of a day shows. Tasks that don't count for the day are
 * left out, and the others keep the order they are given in. `deliverables` has
 * those of the tasks.
 */
export function dailyContent(
  day: Day,
  found: { task: Task; moves: TaskMove[] }[],
  deliverables: { id: number; title: string }[],
  deliverablesFinished: DailySnapshotContent["deliverablesFinished"],
): DailySnapshotContent {
  const byId = new Map(deliverables.map((deliverable) => [deliverable.id, deliverable]));
  const tasks: DailyTask[] = [];
  for (const { task, moves } of found) {
    const standing = standingOn(task, moves, day);
    if (standing) {
      const { id, title, deliverableId } = task;
      const deliverable = deliverableId === null ? null : (byId.get(deliverableId) ?? null);
      tasks.push({ id, title, deliverable, ...standing });
    }
  }
  const count = (state: DailyTask["state"]) => tasks.filter((task) => task.state === state).length;
  return {
    counts: {
      planned: tasks.length,
      done: count("done"),
      carriedOver: count("carried_over"),
      movedByHand: count("moved_by_hand"),
      deliverablesFinished: deliverablesFinished.length,
    },
    tasks,
    deliverablesFinished,
  };
}

/**
 * Every deliverable that a daily snapshot names, on a task or as finished, with its
 * title there. One that it names more than once is there as often.
 */
export function deliverablesNamedIn(
  content: DailySnapshotContent,
): { id: number; title: string }[] {
  return [
    ...content.tasks.flatMap(({ deliverable }) => deliverable ?? []),
    ...content.deliverablesFinished,
  ];
}

/**
 * What the weekly snapshot of a week shows, from what the daily snapshot of each
 * of its days does, Monday first. A day that has none counts 0. `deliverables` has
 * those that the days name, with their titles now. One that isn't among them was
 * deleted, and has its title from the latest day that names it.
 * `deliverablesSlipped` is given as it is.
 */
export function weeklyContent(
  found: { day: Day; content: DailySnapshotContent | undefined }[],
  deliverables: { id: number; title: string }[],
  deliverablesSlipped: WeeklySnapshotContent["deliverablesSlipped"],
): WeeklySnapshotContent {
  const named = found.flatMap(({ content }) => (content ? deliverablesNamedIn(content) : []));
  // Of two titles for one id, the map keeps the last.
  const titles = new Map([...named, ...deliverables].map(({ id, title }) => [id, title]));
  const titled = ({ id, title }: { id: number; title: string }) => ({
    id,
    title: titles.get(id) ?? title,
  });

  const counts = { planned: 0, done: 0, deliverablesFinished: 0 };
  const days: WeeklySnapshotContent["days"] = [];
  const deliverablesFinished: WeeklySnapshotContent["deliverablesFinished"] = [];
  // A map keeps the order in which its keys were first set.
  const movedForward = new Map<number, WeeklySnapshotContent["deliverablesMovedForward"][number]>();
  const moveForward = (deliverable: { id: number; title: string }, tasksDone: number) => {
    const soFar = movedForward.get(deliverable.id)?.tasksDone ?? 0;
    movedForward.set(deliverable.id, { ...titled(deliverable), tasksDone: soFar + tasksDone });
  };

  for (const { day, content } of found) {
    const { planned, done } = content?.counts ?? { planned: 0, done: 0 };
    days.push({ day, planned, done });
    counts.planned += planned;
    counts.done += done;
    counts.deliverablesFinished += content?.counts.deliverablesFinished ?? 0;
    for (const { state, deliverable } of content?.tasks ?? []) {
      if (state === "done" && deliverable) {
        moveForward(deliverable, 1);
      }
    }
    for (const deliverable of content?.deliverablesFinished ?? []) {
      deliverablesFinished.push({ ...titled(deliverable), finishedOn: day });
      moveForward(deliverable, 0);
    }
  }
  return {
    counts,
    days,
    deliverablesFinished,
    deliverablesMovedForward: [...movedForward.values()],
    deliverablesSlipped,
  };
}

type MonthGoal = {
  goal: Pick<Goal, "id" | "title" | "targetDate" | "droppedAt" | "achievedOn">;
  dateChanges: DateChange[];
};

type MonthDeliverable = Pick<
  Deliverable,
  "id" | "goalId" | "title" | "startDate" | "dueDate" | "finishedOn"
>;

/**
 * How each goal stood as a month ended, or stands at `now` in the month in progress. One
 * that had ended before the month, and is still as it was then, is left out.
 * `deliverables` has them as the month ended.
 */
function goalsIn(
  goals: MonthGoal[],
  deliverables: MonthDeliverable[],
  month: Period,
  now: Date,
): MonthlySnapshotContent["goals"] {
  // A month freezes on the day after its last, when what was due on the last is overdue.
  const freezes = periodFreezesAt(month);
  const moment = now.getTime() < freezes.getTime() ? now : freezes;

  const states = new Map<number, { state: DeliverableState }[]>();
  for (const deliverable of deliverables) {
    const own = states.get(deliverable.goalId) ?? [];
    own.push({ state: deliverableState(deliverable, moment) });
    states.set(deliverable.goalId, own);
  }

  return goals
    .flatMap(({ goal, dateChanges }) => {
      const { id, title } = goal;
      const before = goalAtEndOf(goal, dateChanges, dayBefore(month.firstDay), now);
      const { targetDate, status } = goalAtEndOf(goal, dateChanges, month.lastDay, now);
      const hadEnded =
        before.status !== "active" &&
        before.status === status &&
        // Days written as YYYY-MM-DD sort as text.
        (status !== "missed" || targetDate < month.firstDay);
      if (hadEnded) {
        return [];
      }
      const own = states.get(id) ?? [];
      return [{ id, title, targetDate, status, progress: goalProgress(own), pace: goalPace(own) }];
    })
    .sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.id - b.id);
}

/**
 * What the quarterly snapshot of a quarter shows: how each goal stood as it ended, or
 * stands at `now` in the quarter in progress. A goal that had ended before the quarter
 * began is left out, unless its status or its target date has changed since. Each is
 * given with every change of its target date, oldest first, and with all of its
 * deliverables, which its progress at the start and the end is counted from.
 */
export function quarterlyContent(
  quarter: Period,
  found: {
    goal: Goal;
    dateChanges: GoalDateChange[];
    deliverables: Pick<Deliverable, "finishedOn">[];
  }[],
  now: Date,
): QuarterlySnapshotContent {
  const dayBeforeIt = dayBefore(quarter.firstDay);
  const goals: QuarterlySnapshotContent["goals"] = [];
  for (const { goal, dateChanges, deliverables } of found) {
    const before = goalAtEndOf(goal, dateChanges, dayBeforeIt, now);
    const after = goalAtEndOf(goal, dateChanges, quarter.lastDay, now);
    const [from, to] = [before.targetDate, after.targetDate];
    if (before.status === "active" || before.status !== after.status || from !== to) {
      const targetDateChanged = from === to ? null : { from, to };
      goals.push({
        id: goal.id,
        title: goal.title,
        ...after,
        targetDateChanged,
        progressAtStart: progressAtEndOf(deliverables, dayBeforeIt),
        progressAtEnd: progressAtEndOf(deliverables, quarter.lastDay),
      });
    }
  }
  // By the target dates shown, which may not be those that the goals have now.
  goals.sort((a, b) => a.targetDate.localeCompare(b.targetDate) || a.id - b.id);

  const count = (status: GoalStatus) => goals.filter((goal) => goal.status === status).length;
  return {
    counts: {
      achieved: count("achieved"),
      missed: count("missed"),
      dropped: count("dropped"),
      active: count("active"),
      changed: goals.filter(({ targetDateChanged }) => targetDateChanged !== null).length,
    },
    goals,
  };
}

/**
 * What the monthly snapshot of a month shows at `now`, from every goal and every
 * deliverable, each with all of its date changes, oldest first. Each is judged as the
 * month's last day ended, so that finishing or dropping it or changing its date later
 * leaves the month as it was. In the month in progress each is judged at `now`. The due
 * dates moved keep the order that the deliverables are given in.
 */
export function monthlyContent(
  goals: MonthGoal[],
  deliverables: { deliverable: MonthDeliverable; dateChanges: DateChange[] }[],
  month: Period,
  now: Date,
): MonthlySnapshotContent {
  const nextMonth = dayAfter(month.lastDay);
  const asItEnded = deliverables.map(({ deliverable, dateChanges }) =>
    deliverableAtStartOf(deliverable, dateChanges, nextMonth),
  );
  const deliverablesDue = asItEnded
    // Days written as YYYY-MM-DD sort as text.
    .filter(({ dueDate }) => dueDate >= month.firstDay && dueDate <= month.lastDay)
    .map(({ id, title, dueDate, finishedOn }) => ({ id, title, dueDate, finishedOn }))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || a.id - b.id);
  const dueDatesMoved = deliverables.flatMap(({ deliverable, dateChanges }) => {
    const { id, title } = deliverable;
    const moved = dueDateMovedIn(deliverable, dateChanges, month);
    return moved ? { id, title, ...moved } : [];
  });
  return {
    counts: {
      due: deliverablesDue.length,
      delivered: deliverablesDue.filter(({ finishedOn }) => finishedOn !== null).length,
    },
    deliverablesDue,
    dueDatesMoved,
    goals: goalsIn(goals, asItEnded, month, now),
  };
}
