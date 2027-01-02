import { expect, it } from "vitest";
import { deliverables, goals } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { listDeadlinesTool } from "./listDeadlines.ts";

it("gives the unfinished deliverables of the active goals, each in one group by due date", async () => {
  const db = openTestDatabase();
  db.insert(goals)
    .values([
      { title: "Run a half marathon", targetDate: "2027-06-01" },
      { title: "Learn to sail", targetDate: "2027-08-01" },
      { title: "Read ten books", targetDate: "2027-04-01", achievedOn: "2027-02-28" },
      { title: "Refit the kitchen", targetDate: "2027-03-09" },
      { title: "Learn Greek", targetDate: "2027-10-01", droppedAt: "2027-03-01T09:00:00.000Z" },
    ])
    .run();
  const startDate = "2027-02-01";
  db.insert(deliverables)
    .values([
      { goalId: 1, title: "Run 5 km", startDate, dueDate: "2027-03-12", finishedOn: "2027-02-20" },
      { goalId: 1, title: "Run 10 miles", startDate, dueDate: "2027-04-15" },
      { goalId: 1, title: "Run 10 km", startDate, dueDate: "2027-03-09" },
      { goalId: 2, title: "Rig a boat", startDate, dueDate: "2027-03-14" },
      { goalId: 2, title: "Learn a knot", startDate, dueDate: "2027-03-10" },
      { goalId: 3, title: "Read another", startDate, dueDate: "2027-03-12" },
      { goalId: 4, title: "Fit the sink", startDate, dueDate: "2027-03-20" },
      { goalId: 5, title: "Learn the letters", startDate, dueDate: "2027-03-05" },
    ])
    .run();
  const tool = listDeadlinesTool(db);

  expect(tool.status({}, TEST_NOW)).toBe("Reading your deadlines");
  const { text, source } = await tool.run({}, TEST_NOW);

  expect(source).toBe("your deadlines");
  const learnAKnot = {
    title: "Learn a knot",
    goal: "Learn to sail",
    dueDate: "2027-03-10",
    dueDay: "Wed 10 Mar",
    dueFromToday: "today",
  };
  expect(JSON.parse(text)).toEqual({
    nextDeadline: learnAKnot,
    overdue: [
      {
        title: "Run 10 km",
        goal: "Run a half marathon",
        dueDate: "2027-03-09",
        dueDay: "Tue 9 Mar",
        dueFromToday: "1 day ago",
      },
    ],
    thisWeek: [
      learnAKnot,
      {
        title: "Rig a boat",
        goal: "Learn to sail",
        dueDate: "2027-03-14",
        dueDay: "Sun 14 Mar",
        dueFromToday: "in 4 days",
      },
    ],
    later: [
      {
        title: "Run 10 miles",
        goal: "Run a half marathon",
        dueDate: "2027-04-15",
        dueDay: "Thu 15 Apr",
        dueFromToday: "in 36 days",
      },
    ],
  });
});

it("tells the model that a goal's own target date isn't here, and where it is", () => {
  expect(listDeadlinesTool(openTestDatabase()).description).toContain(
    "It doesn't have the target dates of the goals themselves, which list_goals gives.",
  );
});

it("gives empty groups and no next deadline when there are no goals", async () => {
  const { text } = await listDeadlinesTool(openTestDatabase()).run({}, TEST_NOW);

  expect(JSON.parse(text)).toEqual({ nextDeadline: null, overdue: [], thisWeek: [], later: [] });
});
