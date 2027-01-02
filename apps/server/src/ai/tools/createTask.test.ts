import type { NewTask } from "@enzo/shared";
import { expect, it } from "vitest";
import { deliverables, goals } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { createTaskTool } from "./createTask.ts";

const title = "Book the physio";

function tool() {
  const db = openTestDatabase();
  db.insert(goals).values({ title: "Run a half marathon", targetDate: "2027-06-01" }).run();
  db.insert(deliverables)
    .values({ goalId: 1, title: "Run 10 km", startDate: "2027-02-01", dueDate: "2027-04-15" })
    .run();
  return createTaskTool(db);
}

it.each<[string, NewTask, string]>([
  ["with a day", { title, day: "2027-03-12" }, 'Add the task "Book the physio" on Fri 12 Mar'],
  [
    "on a day of another year",
    { title, day: "2028-01-05" },
    'Add the task "Book the physio" on Wed 5 Jan 2028',
  ],
  ["with no day", { title }, 'Add the task "Book the physio", with no day'],
  ["with an empty day", { title, day: null }, 'Add the task "Book the physio", with no day'],
  [
    "under a deliverable",
    { title, day: "2027-03-12", deliverableId: 1 },
    'Add the task "Book the physio" on Fri 12 Mar, under the deliverable "Run 10 km"',
  ],
])("proposes a task %s, and says what it is", async (_what, input, summary) => {
  const createTask = tool();

  expect(createTask.status(input, TEST_NOW)).toBe("Proposing a new task");
  expect(await createTask.run(input, TEST_NOW)).toEqual({
    text: "Proposed. Nothing is changed until John confirms it.",
    proposal: { tool: "create_task", input, summary },
  });
});

it.each<[string, NewTask, string]>([
  [
    "a deliverable that isn't there",
    { title, deliverableId: 7 },
    "There is no deliverable with that number.",
  ],
  ["a frozen day", { title, day: "2027-03-08" }, "That day is frozen."],
])("refuses %s", (_what, input, message) => {
  expect(() => tool().run(input, TEST_NOW)).toThrow(message);
});
