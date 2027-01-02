import { expect, it } from "vitest";
import { deliverables, goals, tasks } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { getGoalTool } from "./getGoal.ts";

it("gives one goal's deliverables in every state, with only the open tasks under each", async () => {
  const db = openTestDatabase();
  db.insert(goals)
    .values([
      { title: "Run a half marathon", why: "To feel strong", targetDate: "2027-06-01" },
      { title: "Learn to sail", targetDate: "2027-08-01" },
    ])
    .run();
  // Not in order of start date, which the lists are in.
  db.insert(deliverables)
    .values([
      {
        goalId: 1,
        title: "Run 5 km",
        startDate: "2027-01-01",
        dueDate: "2027-02-28",
        finishedOn: "2027-02-20",
      },
      {
        goalId: 1,
        title: "Run 10 miles",
        startDate: "2027-03-01",
        dueDate: "2027-04-15",
        notes: "By the river",
      },
      { goalId: 1, title: "Run 10 km", startDate: "2027-02-01", dueDate: "2027-03-09" },
      { goalId: 1, title: "Run the race", startDate: "2027-05-01", dueDate: "2027-06-01" },
      { goalId: 2, title: "Rig a boat", startDate: "2027-03-01", dueDate: "2027-04-01" },
    ])
    .run();
  const day = "2027-03-10";
  db.insert(tasks)
    .values([
      { title: "Run 8 miles", deliverableId: 2, day, position: 0 },
      { title: "Buy shoes", deliverableId: 2, day, doneOn: day, position: 1 },
      { title: "Book a massage", deliverableId: 2, position: 0 },
      { title: "Learn a knot", deliverableId: 5, day, position: 2 },
      { title: "Call the bank", day, position: 3 },
    ])
    .run();
  const tool = getGoalTool(db);

  expect(tool.description).toContain(
    "The tools that propose a change take the ids of goals and deliverables.",
  );
  expect(tool.status({ id: 1 }, TEST_NOW)).toBe("Reading Run a half marathon");
  const { text, source } = await tool.run({ id: 1 }, TEST_NOW);

  expect(source).toBe("the deliverables of Run a half marathon");
  expect(JSON.parse(text)).toEqual({
    id: 1,
    title: "Run a half marathon",
    status: "active",
    targetDate: "2027-06-01",
    targetFromToday: "in 83 days",
    progress: "1 of 4",
    pace: "off_pace",
    unfinished: ["Run 10 km", "Run 10 miles", "Run the race"],
    deliverables: [
      {
        id: 1,
        title: "Run 5 km",
        startDate: "2027-01-01",
        dueDate: "2027-02-28",
        dueDay: "Sun 28 Feb",
        dueFromToday: "10 days ago",
        finishedOn: "2027-02-20",
        state: "finished",
        openTasks: [],
      },
      {
        id: 3,
        title: "Run 10 km",
        startDate: "2027-02-01",
        dueDate: "2027-03-09",
        dueDay: "Tue 9 Mar",
        dueFromToday: "1 day ago",
        finishedOn: null,
        state: "overdue",
        openTasks: [],
      },
      {
        id: 2,
        title: "Run 10 miles",
        startDate: "2027-03-01",
        dueDate: "2027-04-15",
        dueDay: "Thu 15 Apr",
        dueFromToday: "in 36 days",
        finishedOn: null,
        state: "in_progress",
        openTasks: [
          { id: 1, title: "Run 8 miles", day },
          { id: 3, title: "Book a massage", day: null },
        ],
      },
      {
        id: 4,
        title: "Run the race",
        startDate: "2027-05-01",
        dueDate: "2027-06-01",
        dueDay: "Tue 1 Jun",
        dueFromToday: "in 83 days",
        finishedOn: null,
        state: "upcoming",
        openTasks: [],
      },
    ],
  });
});

it("says that there are no goals when a name fits none because there are none", () => {
  const tool = getGoalTool(openTestDatabase());

  expect(() => tool.run({ name: "boat" }, TEST_NOW)).toThrow(
    /^No goal fits "boat"\. There are no goals\.$/,
  );
});
