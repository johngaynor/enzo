import type { Day } from "@enzo/shared";
import { addDeliverable, saveDeliverableFinishedOn } from "../../db/deliverables.ts";
import { addGoal, saveGoalAchievedOn, saveGoalDroppedAt } from "../../db/goals.ts";
import { type Db, inTransaction } from "../../db/open.ts";
import { addTask, saveTaskDoneOn } from "../../db/tasks.ts";

// Made up, and apart from the development database's data in seed/, so that a
// change to one never breaks the other. questions.ts counts on every date here.

/** The moment that every test question is asked: 9 in the morning on Wed 10 March 2027. */
export const ASK_NOW = new Date(2027, 2, 10, 9, 0);

type AskDeliverable = { title: string; start: Day; due: Day; finishedOn?: Day };

type AskGoal = {
  title: string;
  target: Day;
  achievedOn?: Day;
  droppedAt?: Date;
  deliverables: AskDeliverable[];
};

type AskTask = {
  title: string;
  day: Day;
  /** The title of its deliverable. */
  deliverable?: string;
  doneOn?: Day;
};

const GOALS: AskGoal[] = [
  {
    title: "Run a half marathon",
    target: "2027-04-25",
    deliverables: [
      {
        title: "Run 5 km without a break",
        start: "2027-01-04",
        due: "2027-01-24",
        finishedOn: "2027-01-22",
      },
      { title: "Run 10 km", start: "2027-01-25", due: "2027-02-14", finishedOn: "2027-02-13" },
      { title: "Run 15 km", start: "2027-02-15", due: "2027-03-07", finishedOn: "2027-03-06" },
      { title: "Run 18 km", start: "2027-03-08", due: "2027-03-28" },
      { title: "Run the race", start: "2027-04-25", due: "2027-04-25" },
    ],
  },
  {
    title: "Kitchen refit",
    target: "2027-05-28",
    deliverables: [
      {
        title: "Strip out the old kitchen",
        start: "2027-02-01",
        due: "2027-02-19",
        finishedOn: "2027-02-18",
      },
      { title: "Fit the units", start: "2027-02-22", due: "2027-03-12" },
      { title: "Tile the walls", start: "2027-03-15", due: "2027-04-16" },
      { title: "Paint the ceiling", start: "2027-04-19", due: "2027-05-28" },
    ],
  },
  {
    title: "Kitchen garden",
    target: "2027-06-30",
    deliverables: [
      { title: "Build the raised beds", start: "2027-02-15", due: "2027-03-05" },
      { title: "Sow the herbs", start: "2027-04-05", due: "2027-05-07" },
      { title: "Plant the tomatoes", start: "2027-05-17", due: "2027-06-25" },
    ],
  },
  {
    title: "Read six novels",
    target: "2027-02-28",
    achievedOn: "2027-02-20",
    deliverables: [
      {
        title: "Read the first three",
        start: "2027-01-01",
        due: "2027-01-31",
        finishedOn: "2027-01-30",
      },
      {
        title: "Read the last three",
        start: "2027-02-01",
        due: "2027-02-28",
        finishedOn: "2027-02-20",
      },
    ],
  },
  {
    title: "Learn the ukulele",
    target: "2027-07-31",
    droppedAt: new Date(2027, 1, 20, 9, 0),
    deliverables: [
      {
        title: "Learn four chords",
        start: "2027-01-04",
        due: "2027-01-31",
        finishedOn: "2027-01-30",
      },
      { title: "Learn to strum", start: "2027-05-01", due: "2027-05-31" },
      { title: "Play one song", start: "2027-06-01", due: "2027-06-30" },
      { title: "Play for a friend", start: "2027-07-01", due: "2027-07-31" },
    ],
  },
];

const TASKS: AskTask[] = [
  { title: "Long run", day: "2027-03-10", deliverable: "Run 18 km" },
  { title: "Fit the sink unit", day: "2027-03-10", deliverable: "Fit the units" },
  { title: "Call the dentist", day: "2027-03-10" },
  { title: "Water the seedlings", day: "2027-03-10", doneOn: "2027-03-10" },
  { title: "Hang the wall cupboards", day: "2027-03-11", deliverable: "Fit the units" },
  { title: "Order the tiles", day: "2027-03-15", deliverable: "Tile the walls" },
];

/** Fills an empty database with the goals, deliverables and tasks that the test questions are about. */
export function fillAskData(db: Db): void {
  inTransaction(db, (tx) => {
    /** The ids of the deliverables, by title. */
    const ids = new Map<string, number>();
    for (const { title, target, achievedOn, droppedAt, deliverables } of GOALS) {
      const goal = addGoal(tx, { title, targetDate: target });
      for (const { title, start, due, finishedOn } of deliverables) {
        const { id } = addDeliverable(tx, {
          title,
          goalId: goal.id,
          startDate: start,
          dueDate: due,
        });
        ids.set(title, id);
        if (finishedOn) {
          saveDeliverableFinishedOn(tx, id, finishedOn);
        }
      }
      if (achievedOn) {
        saveGoalAchievedOn(tx, goal.id, achievedOn);
      }
      if (droppedAt) {
        saveGoalDroppedAt(tx, goal.id, droppedAt.toISOString());
      }
    }
    for (const { title, day, deliverable, doneOn } of TASKS) {
      const deliverableId = deliverable === undefined ? undefined : ids.get(deliverable);
      const { id } = addTask(tx, { title, day, deliverableId });
      if (doneOn) {
        saveTaskDoneOn(tx, id, doneOn);
      }
    }
  });
}
