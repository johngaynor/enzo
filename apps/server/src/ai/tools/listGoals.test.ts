import { expect, it } from "vitest";
import { deliverables, goals } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { listGoalsTool } from "./listGoals.ts";

it("gives every goal by target date, with its status, progress and pace", async () => {
  const db = openTestDatabase();
  db.insert(goals)
    .values([
      { title: "Run a half marathon", why: "To feel strong", targetDate: "2027-06-01" },
      { title: "Learn to sail", targetDate: "2027-08-01" },
      { title: "Read ten books", targetDate: "2027-03-01", achievedOn: "2027-02-28" },
      { title: "Refit the kitchen", targetDate: "2027-03-09" },
      { title: "Learn Greek", targetDate: "2027-10-01", droppedAt: "2027-03-01T09:00:00.000Z" },
    ])
    .run();
  const startDate = "2027-02-01";
  db.insert(deliverables)
    .values([
      { goalId: 1, title: "Run 5 km", startDate, dueDate: "2027-02-28", finishedOn: "2027-02-20" },
      { goalId: 1, title: "Run 10 km", startDate, dueDate: "2027-03-09" },
      { goalId: 1, title: "Run 10 miles", startDate, dueDate: "2027-04-15" },
      { goalId: 3, title: "Read them", startDate, dueDate: "2027-02-28", finishedOn: "2027-02-28" },
      { goalId: 4, title: "Fit the sink", startDate, dueDate: "2027-03-20" },
    ])
    .run();

  const { text, source } = await listGoalsTool(db).run({}, TEST_NOW);

  expect(source).toBe("your goals");
  expect(JSON.parse(text)).toEqual({
    goals: [
      {
        id: 3,
        title: "Read ten books",
        status: "achieved",
        targetDate: "2027-03-01",
        targetFromToday: "9 days ago",
        progress: "1 of 1",
        pace: "on_pace",
      },
      {
        id: 4,
        title: "Refit the kitchen",
        status: "missed",
        targetDate: "2027-03-09",
        targetFromToday: "1 day ago",
        progress: "0 of 1",
        pace: "on_pace",
      },
      {
        id: 1,
        title: "Run a half marathon",
        status: "active",
        targetDate: "2027-06-01",
        targetFromToday: "in 83 days",
        progress: "1 of 3",
        pace: "off_pace",
      },
      {
        id: 2,
        title: "Learn to sail",
        status: "active",
        targetDate: "2027-08-01",
        targetFromToday: "in 144 days",
        progress: "0 of 0",
        pace: null,
      },
      {
        id: 5,
        title: "Learn Greek",
        status: "dropped",
        targetDate: "2027-10-01",
        targetFromToday: "in 205 days",
        progress: "0 of 0",
        pace: null,
      },
    ],
  });
});
