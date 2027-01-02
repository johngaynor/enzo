import {
  type ChatChange,
  type Day,
  dayOf,
  MAX_TURNS,
  type NewStressRating,
  periodOf,
  type SavedMessage,
  type Task,
  type TokenUse,
} from "@enzo/shared";
import { proposeTask } from "../ai/tools/createTask.ts";
import { proposeGoalDelete } from "../ai/tools/deletes.ts";
import { createTask } from "../changes/createTask.ts";
import { recordWrite, undoWrite } from "../changes/recordWrite.ts";
import {
  addChatChanges,
  addUndoRecord,
  decideChatChanges,
  markChatChangesUndone,
} from "../db/chatChanges.ts";
import { addAnswer, addConversation, addQuestion } from "../db/conversations.ts";
import {
  addDeliverable,
  addDeliverableDateChange,
  findDeliverable,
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
import { saveHoursTarget } from "../db/hoursTargets.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { setSetting } from "../db/settings.ts";
import { addStressContributor, updateStressContributor } from "../db/stressContributors.ts";
import { addStressRating } from "../db/stressRatings.ts";
import { addTask, addTaskMove, nextPosition, saveTaskDoneOn, updateTask } from "../db/tasks.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { addWorkSession, saveWorkSessionEndedAt } from "../db/workSessions.ts";
import { dayFinished, deliverableState, dueDateChange } from "../domain/deliverables.ts";
import { dayAchieved, momentDropped, targetDateChange } from "../domain/goals.ts";
import { dayCompleted, moveByHand } from "../domain/tasks.ts";
import { momentEnded } from "../domain/workSessions.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

/** How many rows the database holds after a seed. */
export type SeedCounts = { goals: number; deliverables: number; tasks: number; snapshots: number };

// Every date below is a number of days from today, which is 0.

/** The oldest day of the history. */
const FIRST_DAY = -120;

/** A date that is changed to another one, on a day of the history. */
type SeedDateChange = { on: number; to: number };

type SeedDeliverable = {
  title: string;
  start: number;
  due: number;
  dueMoved?: SeedDateChange;
  notes?: string;
  finishedOn?: number;
};

type SeedGoal = {
  title: string;
  why?: string;
  /** The day it is added, with all of its deliverables. */
  madeOn: number;
  target: number;
  targetMoved?: SeedDateChange;
  droppedOn?: number;
  deliverables: SeedDeliverable[];
};

/** A task of a past day. Unless it is late or moved, it is done on its own day. */
type SeedPastTask = {
  title: string;
  /** The title of the goal whose deliverable in progress it is under, if there is one that day. */
  goal?: string;
  /** How many days late it is done. Until then it is left unfinished. */
  daysLate?: number;
  /** How many days later it is moved to by hand, and done. */
  daysMoved?: number;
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
    madeOn: FIRST_DAY,
    target: 30,
    targetMoved: { on: -20, to: 60 },
    deliverables: [
      { title: "Follow a four-week base plan", start: -28, due: -2, finishedOn: -3 },
      {
        title: "Run 10 km without a break",
        start: -7,
        due: 7,
        dueMoved: { on: -4, to: 14 },
        notes: "Keep the pace easy enough to talk.",
      },
      { title: "Run 16 km", start: 15, due: 45 },
    ],
  },
  {
    title: "Cook ten new dinners",
    madeOn: -21,
    target: 90,
    deliverables: [
      { title: "Pick the ten recipes", start: -10, due: -3 },
      { title: "Cook the first five dinners", start: 0, due: 30 },
      { title: "Cook the last five dinners", start: 31, due: 85 },
    ],
  },
  {
    title: "Set up the balcony garden",
    madeOn: -90,
    target: -30,
    deliverables: [
      { title: "Build the planters", start: -60, due: -40, finishedOn: -42 },
      { title: "Plant the herbs", start: -39, due: -31, finishedOn: -32 },
    ],
  },
  {
    title: "Learn to play the ukulele",
    madeOn: -25,
    target: 20,
    droppedOn: -2,
    deliverables: [{ title: "Learn four chords", start: -5, due: 10 }],
  },
  {
    title: "Read six novels",
    madeOn: FIRST_DAY,
    target: -15,
    deliverables: [
      { title: "Read the first three", start: -60, due: -35, finishedOn: -37 },
      { title: "Read the last three", start: -34, due: -16 },
    ],
  },
];

/**
 * The tasks of the past days, one list for each day, over and over from the
 * first day on. The late ones of the last few days are still open today.
 */
const PAST_DAYS: SeedPastTask[][] = [
  [
    { title: "Run 4 km", goal: "Run a half marathon" },
    { title: "Read two chapters", goal: "Read six novels" },
    { title: "Water the plants" },
  ],
  [{ title: "Cook a new dinner", goal: "Cook ten new dinners" }, { title: "Tidy the kitchen" }],
  [
    { title: "Read two chapters", goal: "Read six novels" },
    { title: "Sort the post", daysLate: 1 },
  ],
  [
    { title: "Run 5 km at an easy pace", goal: "Run a half marathon" },
    { title: "Work on the balcony", goal: "Set up the balcony garden" },
  ],
  [
    { title: "Read two chapters", goal: "Read six novels" },
    { title: "Buy vegetables for the week" },
  ],
  [
    { title: "Work on the balcony", goal: "Set up the balcony garden" },
    { title: "Mend the kitchen stool", daysLate: 3 },
  ],
  [],
  [
    { title: "Run 6 km", goal: "Run a half marathon" },
    { title: "Water the plants" },
    { title: "Sort the old photos", daysLate: 2 },
  ],
  [
    { title: "Cook a new dinner", goal: "Cook ten new dinners" },
    { title: "Read two chapters", goal: "Read six novels" },
  ],
  [{ title: "Run 4 km", goal: "Run a half marathon" }, { title: "Sweep the hallway" }],
  [
    { title: "Read two chapters", goal: "Read six novels" },
    { title: "Clean the windows", daysMoved: 2 },
  ],
  [
    { title: "Work on the balcony", goal: "Set up the balcony garden" },
    { title: "Buy vegetables for the week" },
  ],
  [
    { title: "Run 5 km at an easy pace", goal: "Run a half marathon" },
    { title: "Dust the shelves" },
  ],
  [],
];

/** The tasks that are added today, for today, the days ahead and no day. */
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

/** When work starts and ends on each past weekday, as an hour and a minute. */
const WORK_HOURS: { from: [hour: number, minute: number]; to: [hour: number, minute: number] }[] = [
  { from: [9, 0], to: [12, 30] },
  { from: [13, 15], to: [17, 0] },
];

/** How long the one session that is still running has run. */
const RUNNING_FOR_MINUTES = 75;

/** How long ago the finished session before it began and ended. Both are today after 03:30. */
const FINISHED_FROM_MINUTES_AGO = 210;
const FINISHED_TO_MINUTES_AGO = 120;

/** A contributor to stress that is removed, so that only older ratings name it. */
const REMOVED_CONTRIBUTOR = "Commute";

/** What can add to stress or relieve it: those that the migration puts in, and the removed one. */
const CONTRIBUTORS = [
  "Work",
  "Training",
  "Sleep",
  "Food",
  "Family",
  "Friends",
  "Money",
  "Health",
  REMOVED_CONTRIBUTOR,
];

/** The day on which it is removed, in the morning. No rating names it from then on. */
const CONTRIBUTOR_REMOVED_ON = -30;

/** A rating, with the names of its contributors on each side. */
type SeedStress = Pick<NewStressRating, "level" | "note"> & {
  adding?: string[];
  relieving?: string[];
};

/**
 * How stressful it was at the end of each past weekday, over and over from the
 * first one on. There are seven, so that a level isn't always on the same day of
 * the week.
 */
const STRESS: SeedStress[] = [
  { level: 2, note: null, relieving: ["Training"] },
  { level: 3, note: null, adding: ["Work"], relieving: ["Friends", "Food"] },
  {
    level: 4,
    note: "Three calls in a row",
    adding: ["Work", REMOVED_CONTRIBUTOR],
    relieving: ["Training"],
  },
  { level: 1, note: "A quiet day", relieving: ["Work", "Sleep", "Family"] },
  { level: 5, note: "Two deadlines on one day", adding: ["Work", "Sleep", "Money"] },
  { level: 3, note: null },
  { level: 2, note: null, adding: ["Training", REMOVED_CONTRIBUTOR], relieving: ["Health"] },
];

/** The ratings made shortly before now, and how long ago. All are today after 03:00. */
const STRESS_TODAY: (SeedStress & { madeMinutesAgo: number })[] = [
  { madeMinutesAgo: 170, level: 2, note: null },
  { madeMinutesAgo: 95, level: 4, note: "Two calls ran over" },
  { madeMinutesAgo: 20, level: 3, note: null, adding: ["Work"], relieving: ["Training"] },
];

/** The name of the model that most made-up calls went to. It has a price, so Settings shows a cost. */
const SEED_MODEL = "Claude (claude-sonnet-5-6)";

/** A question, how its answer ended, and what its call to the model used. */
type SeedTurn = {
  question: string;
  answer: Pick<SavedMessage, "text" | "source"> & { state: NonNullable<SavedMessage["state"]> };
  used: Pick<TokenUse, "tokensIn" | "tokensOut">;
  /** The name of the model that the call went to. SEED_MODEL when left out. */
  model?: string;
  /** The new task that the answer proposed, on a day or on none, and what became of it. */
  proposed?: { title: string; day: number | null; state: ChatChange["state"] };
  /** The title of the goal that the answer proposed to delete, which waits. */
  proposedDelete?: string;
};

/** The days that the full conversation asks about, one in each question. */
const FULL_CONVERSATION: SeedTurn[] = Array.from({ length: MAX_TURNS }, (_, index) => ({
  question: `What was on the list ${index + 3} days ago?`,
  answer: {
    text: `${1 + (index % 4)} ${index % 4 === 0 ? "task" : "tasks"}.`,
    source: "From: your tasks for that day",
    state: "finished",
  },
  used: { tokensIn: 1200 + 40 * index, tokensOut: 12 },
}));

/**
 * The saved conversations, oldest first, each of one evening but today's, with an
 * answer in every state. The first is full.
 */
const CONVERSATIONS: { on: number; turns: SeedTurn[] }[] = [
  { on: -5, turns: FULL_CONVERSATION },
  {
    on: -2,
    turns: [
      {
        question: "What are my active goals?",
        answer: {
          text: "## Among them\n1. Run a half marathon\n2. Cook ten new dinners",
          source: "From: your goals",
          state: "finished",
        },
        used: { tokensIn: 1850, tokensOut: 64 },
      },
      {
        question: "How close am I to the half marathon?",
        answer: { text: "One of its three deliverables", source: null, state: "stopped" },
        used: { tokensIn: null, tokensOut: null },
      },
    ],
  },
  {
    on: -1,
    turns: [
      {
        question: "What is on the list for today?",
        answer: { text: "", source: null, state: "failed" },
        used: { tokensIn: null, tokensOut: null },
      },
    ],
  },
  {
    on: 0,
    turns: [
      // These three are of today, so that on every day of the month its cost counts the other
      // models that have a price, and Settings names one that has none.
      {
        question: "How many active goals do I have?",
        answer: {
          text: "Two: Run a half marathon and Cook ten new dinners.",
          source: "From: your goals",
          state: "finished",
        },
        used: { tokensIn: 1880, tokensOut: 30 },
        model: "Claude (claude-opus-5-6)",
      },
      {
        question: "Which goal did I drop?",
        answer: {
          text: "Learn to play the ukulele.",
          source: "From: your goals",
          state: "finished",
        },
        used: { tokensIn: 1890, tokensOut: 12 },
        model: "Claude (claude-haiku-5-5)",
      },
      {
        question: "Which deliverables are due next?",
        answer: { text: "", source: null, state: "failed" },
        used: { tokensIn: null, tokensOut: null },
        model: "Claude (made-up-model)",
      },
      {
        question: "Which deliverables are due next?",
        answer: {
          text: "Two are due next:\n**Run a half marathon**\n- Run **16 km**\n**Cook ten new dinners**\n- Cook the first five dinners",
          source: "From: your goals",
          state: "finished",
        },
        used: { tokensIn: 1910, tokensOut: 41 },
      },
    ],
  },
  {
    // A proposed change in every state.
    on: 0,
    turns: [
      {
        question: "Add a task for today: book the physio.",
        answer: {
          text: 'I proposed the task "Book the physio" for today. Confirm it to add it.',
          source: null,
          state: "finished",
        },
        used: { tokensIn: 4200, tokensOut: 90 },
        proposed: { title: "Book the physio", day: 0, state: "confirmed" },
      },
      {
        question: "Add one to buy a birthday card too.",
        answer: {
          text: 'I proposed the task "Buy a birthday card", with no day. Confirm it to add it.',
          source: null,
          state: "finished",
        },
        used: { tokensIn: 4400, tokensOut: 90 },
        proposed: { title: "Buy a birthday card", day: null, state: "cancelled" },
      },
      {
        question: "Add one to post the parcel today.",
        answer: {
          text: 'I proposed the task "Post the parcel" for today. Confirm it to add it.',
          source: null,
          state: "finished",
        },
        used: { tokensIn: 4500, tokensOut: 90 },
        proposed: { title: "Post the parcel", day: 0, state: "undone" },
      },
      {
        question: "And descale the kettle tomorrow.",
        answer: {
          text: 'I proposed the task "Descale the kettle" for tomorrow. Confirm it to add it.',
          source: null,
          state: "finished",
        },
        used: { tokensIn: 4600, tokensOut: 90 },
        proposed: { title: "Descale the kettle", day: 1, state: "waiting" },
      },
    ],
  },
  {
    // A delete that waits, whose Confirm looks different.
    on: 0,
    turns: [
      {
        question: "Delete the goal Read six novels.",
        answer: {
          text: 'I proposed to delete the goal "Read six novels". Confirm it to delete it.',
          source: "From: your goals",
          state: "finished",
        },
        used: { tokensIn: 4200, tokensOut: 90 },
        proposedDelete: "Read six novels",
      },
    ],
  },
];

/** The ids of the goals and the deliverables made so far, by title, and of the contributors, by name. */
type SeedIds = {
  goals: Map<string, number>;
  deliverables: Map<string, number>;
  contributors: Map<string, number>;
};

/**
 * Replaces everything in the database with made-up goals, deliverables, tasks,
 * work sessions, hours targets, stress ratings, contributors and conversations, and says how
 * many rows of the main tables it then holds. It lives through the days before `now`, morning
 * and evening, and writes as the routes do, with the same
 * functions in the same order, so that the carry-overs and the snapshots are
 * those that the server saves by itself.
 *
 * It is one transaction, so that a server on the same file never sees it half
 * filled, and a failure leaves the old rows. That is why it runs the catch-up
 * inside it, on the same connection, and not outside as a route does. A route
 * may refuse and must keep what was saved. Here all of it is kept or none.
 */
export function seed(db: Db, now: Date): SeedCounts {
  return inTransaction(db, (tx) => {
    clearEveryTable(tx);
    const ids: SeedIds = { goals: new Map(), deliverables: new Map(), contributors: new Map() };
    // Clearing took those that the migration put in too.
    for (const name of CONTRIBUTORS) {
      ids.contributors.set(name, addStressContributor(tx, name).id);
    }
    /** The ids of the tasks to check off on each day. Those for today or later stay open. */
    const toCheckOff = new Map<number, number[]>();
    /**
     * Both start on a Monday, as the route saves them. The oldest weeks have no target. Of
     * the three weeks before this one, on any weekday, the newest is over the second target
     * and the oldest under the first.
     */
    const hoursTargets = [
      { hoursPerWeek: 40, appliesFrom: periodOf("weekly", dayAt(now, -90)).firstDay },
      { hoursPerWeek: 36, appliesFrom: periodOf("weekly", dayAt(now, -10)).firstDay },
    ];
    let daysWorked = 0;

    for (let offset = FIRST_DAY; offset < 0; offset += 1) {
      const morning = momentAt(now, offset, 8);
      runCatchUp(db, morning);
      for (const goal of GOALS.filter(({ madeOn }) => madeOn === offset)) {
        makeGoal(tx, goal, ids, now);
      }
      const toMove: { task: Task; to: number }[] = [];
      for (const content of PAST_DAYS[(offset - FIRST_DAY) % PAST_DAYS.length] ?? []) {
        const { title, goal, daysLate = 0, daysMoved = 0 } = content;
        const goalId = goal === undefined ? undefined : ids.goals.get(goal);
        const deliverableId = deliverableInProgress(tx, goalId, morning);
        const task = addTask(tx, { title, day: dayAt(now, offset), deliverableId });
        if (daysMoved > 0) {
          toMove.push({ task, to: offset + daysMoved });
        }
        const doneOn = offset + daysLate + daysMoved;
        toCheckOff.set(doneOn, [...(toCheckOff.get(doneOn) ?? []), task.id]);
      }

      const today = dayOf(morning);
      for (const target of hoursTargets.filter(({ appliesFrom }) => appliesFrom === today)) {
        saveHoursTarget(tx, target);
      }
      if (offset === CONTRIBUTOR_REMOVED_ON) {
        const id = idOf(ids.contributors, REMOVED_CONTRIBUTOR);
        updateStressContributor(tx, id, { removedAt: morning.toISOString() });
      }
      if (isWeekday(morning)) {
        const stress = stressOfDay(STRESS[daysWorked % STRESS.length], ids, offset);
        workOneDay(tx, now, offset, stress);
        daysWorked += 1;
      }

      const evening = momentAt(now, offset, 21);
      runCatchUp(db, evening);
      for (const id of toCheckOff.get(offset) ?? []) {
        saveTaskDoneOn(tx, id, dayCompleted(dayOf(evening), evening));
      }
      for (const { task, to } of toMove) {
        moveTask(tx, task, dayAt(now, to), evening);
      }
      for (const goal of GOALS) {
        changeGoal(tx, goal, ids, offset, now, evening);
      }
    }

    runCatchUp(db, now);
    for (const task of TASKS) {
      seedTask(tx, task, ids, now);
    }
    const minutesAgo = (minutes: number) =>
      new Date(now.getTime() - minutes * 60_000).toISOString();
    addWorkSession(tx, {
      startedAt: minutesAgo(FINISHED_FROM_MINUTES_AGO),
      endedAt: minutesAgo(FINISHED_TO_MINUTES_AGO),
    });
    addWorkSession(tx, { startedAt: minutesAgo(RUNNING_FOR_MINUTES), endedAt: null });
    for (const { madeMinutesAgo, ...content } of STRESS_TODAY) {
      const stress = stressOfDay(content, ids, 0);
      if (stress) {
        addStressRating(tx, stress, minutesAgo(madeMinutesAgo));
      }
    }
    setSetting(tx, "show-carry-over-count", "on");
    setSetting(tx, "use-ai", "on");
    setSetting(tx, "show-work", "on");
    setSetting(tx, "show-mentals", "on");
    // Above what the made-up conversations cost, so that the chat answers.
    setSetting(tx, "ai-monthly-limit", "5");
    setSetting(tx, "chat-model", "claude-sonnet-5-6");
    for (const conversation of CONVERSATIONS) {
      seedConversation(tx, conversation, ids, now);
    }

    const { goals, deliverables, tasks, snapshots } = readEveryTable(tx);
    return {
      goals: goals.length,
      deliverables: deliverables.length,
      tasks: tasks.length,
      snapshots: snapshots.length,
    };
  });
}

/** A time, in local time, of the day that is a number of days after the day of `now`. */
function momentAt(now: Date, offset: number, hour: number, minute = 0): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset, hour, minute);
}

/** Whether a moment is on a Monday to Friday, local time. */
function isWeekday(moment: Date): boolean {
  return moment.getDay() !== 0 && moment.getDay() !== 6;
}

/** Clocks in and out through one day, and rates its stress as the last session ends. */
function workOneDay(
  tx: Queryable,
  now: Date,
  offset: number,
  stress: NewStressRating | undefined,
): void {
  let end: string | undefined;
  for (const { from, to } of WORK_HOURS) {
    const startedAt = momentAt(now, offset, ...from).toISOString();
    const session = addWorkSession(tx, { startedAt, endedAt: null });
    end = momentEnded(session, momentAt(now, offset, ...to));
    saveWorkSessionEndedAt(tx, session.id, end);
  }
  if (stress && end !== undefined) {
    addStressRating(tx, stress, end);
  }
}

/** A rating with the ids of its contributors, without the removed one from the day it is removed. */
function stressOfDay(
  content: SeedStress | undefined,
  ids: SeedIds,
  offset: number,
): NewStressRating | undefined {
  if (!content) {
    return undefined;
  }
  const { level, note, adding = [], relieving = [] } = content;
  const idsOf = (names: string[]) =>
    names
      .filter((name) => name !== REMOVED_CONTRIBUTOR || offset < CONTRIBUTOR_REMOVED_ON)
      .map((name) => idOf(ids.contributors, name));
  return { level, note, adding: idsOf(adding), relieving: idsOf(relieving) };
}

/** The local day that is a number of days after the day of `now`, or before it when negative. */
function dayAt(now: Date, offset: number): Day {
  return dayOf(momentAt(now, offset, 0));
}

/** The id that a title was saved with. */
function idOf(ids: ReadonlyMap<string, number>, title: string): number {
  const id = ids.get(title);
  if (id === undefined) {
    throw new Error(`The seed has made nothing called "${title}" yet.`);
  }
  return id;
}

/** Saves a goal with its deliverables, as they are before anything is changed, and notes their ids. */
function makeGoal(tx: Queryable, content: SeedGoal, ids: SeedIds, now: Date): void {
  const { title, why, target } = content;
  const goal = addGoal(tx, { title, why, targetDate: dayAt(now, target) });
  ids.goals.set(title, goal.id);
  for (const { title, start, due, notes } of content.deliverables) {
    const startDate = dayAt(now, start);
    const dueDate = dayAt(now, due);
    const { id } = addDeliverable(tx, { title, goalId: goal.id, startDate, dueDate, notes });
    ids.deliverables.set(title, id);
  }
}

/** Makes the changes of a goal and its deliverables that are for one day, at a `moment` of it. */
function changeGoal(
  tx: Queryable,
  content: SeedGoal,
  ids: SeedIds,
  offset: number,
  now: Date,
  moment: Date,
): void {
  const { title, targetMoved, droppedOn, deliverables } = content;
  for (const deliverable of deliverables) {
    changeDeliverable(tx, deliverable, ids, offset, now, moment);
  }
  if (targetMoved?.on === offset) {
    const goal = goalOf(tx, idOf(ids.goals, title));
    const edit = { targetDate: dayAt(now, targetMoved.to) };
    const change = targetDateChange(goal, edit, moment);
    updateGoal(tx, goal.id, edit);
    if (change) {
      addGoalDateChange(tx, goal.id, change);
    }
  }
  if (droppedOn === offset) {
    const goal = goalOf(tx, idOf(ids.goals, title));
    saveGoalDroppedAt(tx, goal.id, momentDropped(goal, moment));
  }
}

function changeDeliverable(
  tx: Queryable,
  content: SeedDeliverable,
  ids: SeedIds,
  offset: number,
  now: Date,
  moment: Date,
): void {
  const { title, dueMoved, finishedOn } = content;
  if (dueMoved?.on !== offset && finishedOn !== offset) {
    return;
  }
  const found = findDeliverable(tx, idOf(ids.deliverables, title));
  if (!found) {
    throw new Error(`The seed has lost the deliverable "${title}".`);
  }
  const { deliverable } = found;
  if (finishedOn === offset) {
    saveDeliverableFinishedOn(tx, deliverable.id, dayFinished(deliverable, moment));
    updateGoalAchieved(tx, deliverable.goalId, moment);
  }
  if (dueMoved?.on === offset) {
    const edit = { dueDate: dayAt(now, dueMoved.to) };
    const change = dueDateChange(deliverable, edit, moment);
    updateDeliverable(tx, deliverable.id, edit);
    if (change) {
      addDeliverableDateChange(tx, deliverable.id, change);
    }
  }
}

function goalOf(tx: Queryable, goalId: number) {
  const goal = findGoal(tx, goalId);
  if (!goal) {
    throw new Error(`The seed has no goal with the id ${goalId}.`);
  }
  return goal;
}

/** Brings a goal's achieved day in line with its deliverables, as the deliverable routes do. */
function updateGoalAchieved(tx: Queryable, goalId: number, moment: Date): void {
  const deliverables = listDeliverables(tx, goalId).map(({ deliverable }) => deliverable);
  saveGoalAchievedOn(tx, goalId, dayAchieved(goalOf(tx, goalId), deliverables, moment));
}

/** The id of a goal's first deliverable in progress, or undefined with none, or with no goal yet. */
function deliverableInProgress(
  tx: Queryable,
  goalId: number | undefined,
  moment: Date,
): number | undefined {
  if (goalId === undefined) {
    return undefined;
  }
  return listDeliverables(tx, goalId).find(
    ({ deliverable }) => deliverableState(deliverable, moment) === "in_progress",
  )?.deliverable.id;
}

/** Moves a task by hand to another day, last in its list. */
function moveTask(tx: Queryable, task: Task, day: Day, moment: Date): void {
  const edit = { day };
  const position = nextPosition(tx, day);
  const move = moveByHand(task, edit, moment);
  updateTask(tx, task.id, edit, position);
  if (move) {
    addTaskMove(tx, task.id, move);
  }
}

/** Saves a conversation, what its calls used and what it proposed, as the chat's routes do. */
function seedConversation(
  tx: Queryable,
  { on, turns }: { on: number; turns: SeedTurn[] },
  ids: SeedIds,
  now: Date,
): void {
  // This evening may be still to come, and nothing is saved later than now.
  const evening = momentAt(now, on, 20);
  const asked = evening < now ? evening : now;
  const moment = asked.toISOString();
  const { id } = addConversation(tx, moment);
  for (const [index, seedTurn] of turns.entries()) {
    const { question, answer, used, model = SEED_MODEL, proposed, proposedDelete } = seedTurn;
    const turn = index + 1;
    addQuestion(tx, id, turn, question);
    addTokenUse(tx, { calledAt: moment, model, ...used });
    addAnswer(tx, id, turn, answer);
    if (proposedDelete !== undefined) {
      const input = { id: idOf(ids.goals, proposedDelete) };
      addChatChanges(tx, id, turn, [proposeGoalDelete(tx, input)], null);
    }
    if (proposed) {
      const { title, state } = proposed;
      const input = { title, day: proposed.day === null ? null : dayAt(now, proposed.day) };
      addChatChanges(tx, id, turn, [proposeTask(tx, input, asked)], null);
      if (state === "cancelled") {
        decideChatChanges(tx, id, turn, "cancelled", moment);
      }
      if (state === "confirmed" || state === "undone") {
        const rows = recordWrite(tx, () => createTask(tx, input, asked));
        addUndoRecord(tx, id, turn, rows);
        decideChatChanges(tx, id, turn, "confirmed", moment);
        if (state === "undone") {
          undoWrite(tx, rows, { writtenAt: asked, now: asked });
          markChatChangesUndone(tx, id, turn);
        }
      }
    }
  }
}

/** Saves one of the tasks that are added today. */
function seedTask(tx: Queryable, content: SeedTask, ids: SeedIds, now: Date): void {
  const { title, movedTo, deliverable } = content;
  const deliverableId = deliverable === undefined ? undefined : idOf(ids.deliverables, deliverable);
  const day = content.day === null ? null : dayAt(now, content.day);
  const task = addTask(tx, { title, day, deliverableId });
  if (movedTo !== undefined) {
    moveTask(tx, task, dayAt(now, movedTo), now);
  }
  if (content.done) {
    saveTaskDoneOn(tx, task.id, dayCompleted(dayOf(now), now));
  }
}
