import { type Day, dayOf } from "@enzo/shared";
import {
  addDeliverable,
  addDeliverableDateChange,
  listDeliverables,
  saveDeliverableFinishedOn,
  updateDeliverable,
} from "../db/deliverables.ts";
import { clearEveryTable, readEveryTable } from "../db/export.ts";
import {
  addGoal,
  addGoalDateChange,
  findGoal,
  saveGoalAchievedOn,
  saveGoalDroppedAt,
  updateGoal,
} from "../db/goals.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { setSetting } from "../db/settings.ts";
import { addTask, addTaskMove, nextPosition, saveTaskDoneOn, updateTask } from "../db/tasks.ts";
import { dayFinished, dueDateChange } from "../domain/deliverables.ts";
import { dayAchieved, momentDropped, targetDateChange } from "../domain/goals.ts";
import { dayCompleted, moveByHand } from "../domain/tasks.ts";

/** How many rows the database holds after a seed. */
export type SeedCounts = { goals: number; deliverables: number; tasks: number; snapshots: number };

// Every date below is a number of days from today, which is 0.

type SeedDeliverable = {
  title: string;
  start: number;
  due: number;
  /** The due date it is moved to after it was added. */
  dueMovedTo?: number;
  notes?: string;
  finished?: boolean;
};

type SeedGoal = {
  title: string;
  why?: string;
  target: number;
  /** The target date it is moved to after it was added. */
  targetMovedTo?: number;
  dropped?: boolean;
  deliverables: SeedDeliverable[];
};

type SeedTask = {
  title: string;
  /** `null` for an unplanned task. */
  day: number | null;
  /** The day it is moved to by hand after it was added. */
  movedTo?: number;
  /** The title of its deliverable. */
  deliverable?: string;
  done?: boolean;
};

const GOALS: SeedGoal[] = [
  {
    title: "Run a half marathon",
    why: "To feel fit, and to enjoy the finish.",
    target: 30,
    targetMovedTo: 60,
    deliverables: [
      { title: "Follow a four-week base plan", start: -28, due: -2, finished: true },
      {
        title: "Run 10 km without a break",
        start: -7,
        due: 7,
        dueMovedTo: 14,
        notes: "Keep the pace easy enough to talk.",
      },
      { title: "Run 16 km", start: 15, due: 45 },
    ],
  },
  {
    title: "Cook ten new dinners",
    target: 90,
    deliverables: [
      { title: "Pick the ten recipes", start: -10, due: -3 },
      { title: "Cook the first five dinners", start: 0, due: 30 },
      { title: "Cook the last five dinners", start: 31, due: 85 },
    ],
  },
  {
    title: "Set up the balcony garden",
    target: -30,
    deliverables: [
      { title: "Build the planters", start: -60, due: -40, finished: true },
      { title: "Plant the herbs", start: -39, due: -31, finished: true },
    ],
  },
  {
    title: "Learn to play the ukulele",
    target: 20,
    dropped: true,
    deliverables: [{ title: "Learn four chords", start: -5, due: 10 }],
  },
  {
    title: "Read six novels",
    target: -15,
    deliverables: [
      { title: "Read the first three", start: -60, due: -35, finished: true },
      { title: "Read the last three", start: -34, due: -16 },
    ],
  },
];

const TASKS: SeedTask[] = [
  {
    title: "Run 5 km at an easy pace",
    day: 0,
    deliverable: "Run 10 km without a break",
    done: true,
  },
  {
    title: "Buy vegetables for the curry",
    day: 0,
    deliverable: "Cook the first five dinners",
    done: true,
  },
  { title: "Water the plants", day: 0, done: true },
  { title: "Choose two soup recipes", day: 0, deliverable: "Pick the ten recipes" },
  { title: "Renew the library card", day: 0 },
  { title: "Tidy the desk", day: 0 },
  {
    title: "Stretch for ten minutes",
    day: 1,
    movedTo: 0,
    deliverable: "Run 10 km without a break",
  },
  { title: "Mend the bike light", day: 0, movedTo: 2 },
  { title: "Cook the lentil curry", day: 1, deliverable: "Cook the first five dinners" },
  { title: "Run 7 km", day: 2, deliverable: "Run 10 km without a break" },
  { title: "Return the library books", day: 3 },
  { title: "Try the tomato soup", day: 5, deliverable: "Cook the first five dinners" },
  { title: "Look for a second-hand bookshelf", day: null },
  { title: "Plan a 16 km route", day: null, deliverable: "Run 16 km" },
];

/**
 * Replaces everything in the database with made-up goals, deliverables and
 * tasks, all made at `now`, and says how many it then holds. It is one
 * transaction, so that a server on the same file never sees it half filled, and
 * a failure leaves the old rows. It writes as the routes do, with the same
 * functions in the same order.
 */
export function seed(db: Db, now: Date): SeedCounts {
  return inTransaction(db, (tx) => {
    clearEveryTable(tx);
    const deliverableIds = new Map<string, number>();
    for (const goal of GOALS) {
      seedGoal(tx, goal, deliverableIds, now);
    }
    for (const task of TASKS) {
      seedTask(tx, task, deliverableIds, now);
    }
    setSetting(tx, "show-carry-over-count", "on");

    const { goals, deliverables, tasks, snapshots } = readEveryTable(tx);
    return {
      goals: goals.length,
      deliverables: deliverables.length,
      tasks: tasks.length,
      snapshots: snapshots.length,
    };
  });
}

/** The local day that is a number of days after the day of `now`, or before it when negative. */
function dayAt(now: Date, offset: number): Day {
  return dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset));
}

/** Saves a goal with its deliverables, and notes the id of each deliverable by its title. */
function seedGoal(
  tx: Queryable,
  content: SeedGoal,
  deliverableIds: Map<string, number>,
  now: Date,
): void {
  const { title, why, target, targetMovedTo } = content;
  const goal = addGoal(tx, { title, why, targetDate: dayAt(now, target) });
  if (targetMovedTo !== undefined) {
    const edit = { targetDate: dayAt(now, targetMovedTo) };
    const change = targetDateChange(goal, edit, now);
    updateGoal(tx, goal.id, edit);
    if (change) {
      addGoalDateChange(tx, goal.id, change);
    }
  }
  for (const deliverable of content.deliverables) {
    deliverableIds.set(deliverable.title, seedDeliverable(tx, goal.id, deliverable, now));
  }
  if (content.dropped) {
    saveGoalDroppedAt(tx, goal.id, momentDropped(goal, now));
  }
}

/** Saves a deliverable and gives back its id. */
function seedDeliverable(
  tx: Queryable,
  goalId: number,
  content: SeedDeliverable,
  now: Date,
): number {
  const { title, start, due, dueMovedTo, notes } = content;
  const deliverable = addDeliverable(tx, {
    title,
    goalId,
    startDate: dayAt(now, start),
    dueDate: dayAt(now, due),
    notes,
  });
  updateGoalAchieved(tx, goalId, now);
  if (dueMovedTo !== undefined) {
    const edit = { dueDate: dayAt(now, dueMovedTo) };
    const change = dueDateChange(deliverable, edit, now);
    updateDeliverable(tx, deliverable.id, edit);
    if (change) {
      addDeliverableDateChange(tx, deliverable.id, change);
    }
  }
  if (content.finished) {
    saveDeliverableFinishedOn(tx, deliverable.id, dayFinished(deliverable, now));
    updateGoalAchieved(tx, goalId, now);
  }
  return deliverable.id;
}

/** Brings a goal's achieved day in line with its deliverables, as the deliverable routes do. */
function updateGoalAchieved(tx: Queryable, goalId: number, now: Date): void {
  const goal = findGoal(tx, goalId);
  if (!goal) {
    throw new Error(`The seed has no goal with the id ${goalId}.`);
  }
  const deliverables = listDeliverables(tx, goalId).map(({ deliverable }) => deliverable);
  saveGoalAchievedOn(tx, goalId, dayAchieved(goal, deliverables, now));
}

function seedTask(
  tx: Queryable,
  content: SeedTask,
  deliverableIds: ReadonlyMap<string, number>,
  now: Date,
): void {
  const { title, movedTo } = content;
  const deliverableId =
    content.deliverable === undefined ? undefined : deliverableIds.get(content.deliverable);
  if (content.deliverable !== undefined && deliverableId === undefined) {
    throw new Error(`The seed has no deliverable called "${content.deliverable}".`);
  }
  const day = content.day === null ? null : dayAt(now, content.day);
  const task = addTask(tx, { title, day, deliverableId });
  if (movedTo !== undefined) {
    const edit = { day: dayAt(now, movedTo) };
    const position = nextPosition(tx, edit.day);
    const move = moveByHand(task, edit, now);
    updateTask(tx, task.id, edit, position);
    if (move) {
      addTaskMove(tx, task.id, move);
    }
  }
  if (content.done) {
    saveTaskDoneOn(tx, task.id, dayCompleted(dayOf(now), now));
  }
}
