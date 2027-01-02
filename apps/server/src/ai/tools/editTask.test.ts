import type { EditTask } from "@enzo/shared";
import { expect, it } from "vitest";
import { deliverables, goals, tasks } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { editTaskTool } from "./editTask.ts";

const TODAY = "2027-03-10";

/** The tool, with task 1 on today under deliverable 1, and task 2 with neither. */
function tool() {
  const db = openTestDatabase();
  db.insert(goals).values({ title: "Run a half marathon", targetDate: "2027-06-01" }).run();
  const dates = { goalId: 1, startDate: "2027-02-01", dueDate: "2027-04-15" };
  db.insert(deliverables)
    .values([
      { ...dates, title: "Run 10 km" },
      { ...dates, title: "Run 18 km" },
    ])
    .run();
  db.insert(tasks)
    .values([
      { title: "Long run", day: TODAY, deliverableId: 1, position: 0 },
      { title: "Stretch", position: 0 },
    ])
    .run();
  return editTaskTool(db);
}

// The last is what is saved to be made, when that isn't all that was asked for.
it.each<[string, number, EditTask, string, EditTask?]>([
  ["a title", 1, { title: "Short run" }, 'Rename the task "Long run" to "Short run"'],
  ["a day", 1, { day: "2027-03-11" }, 'Move the task "Long run" from Wed 10 Mar to Thu 11 Mar'],
  [
    "a day of another year",
    1,
    { day: "2028-01-05" },
    'Move the task "Long run" from Wed 10 Mar to Wed 5 Jan 2028',
  ],
  ["no day", 1, { day: null }, 'Move the task "Long run" from Wed 10 Mar to no day'],
  ["a first day", 2, { day: TODAY }, 'Move the task "Stretch" from no day to Wed 10 Mar'],
  [
    "a first deliverable",
    2,
    { deliverableId: 1 },
    'Put the task "Stretch" under the deliverable "Run 10 km"',
  ],
  [
    "another deliverable",
    1,
    { deliverableId: 2 },
    'Put the task "Long run" under the deliverable "Run 18 km"',
  ],
  [
    "no deliverable",
    1,
    { deliverableId: null },
    'Take the task "Long run" out of the deliverable "Run 10 km"',
  ],
  [
    "a title and a day",
    1,
    { title: "Short run", day: "2027-03-11" },
    'Rename the task "Long run" to "Short run", and move it from Wed 10 Mar to Thu 11 Mar',
  ],
  [
    "a day and no deliverable",
    1,
    { day: "2027-03-11", deliverableId: null },
    'Move the task "Long run" from Wed 10 Mar to Thu 11 Mar, and take it out of the deliverable "Run 10 km"',
  ],
  [
    "all three",
    1,
    { title: "Short run", day: "2027-03-11", deliverableId: 2 },
    'Rename the task "Long run" to "Short run", move it from Wed 10 Mar to Thu 11 Mar, and put it under the deliverable "Run 18 km"',
  ],
  [
    "a title, and the day and deliverable it has",
    1,
    { title: "Short run", day: TODAY, deliverableId: 1 },
    'Rename the task "Long run" to "Short run"',
    { title: "Short run" },
  ],
])("proposes %s, and says what changes", async (_what, id, edit, summary, saved = edit) => {
  const editTask = tool();

  expect(editTask.status({ id, ...edit }, TEST_NOW)).toBe(
    `Proposing a change to ${id === 1 ? "Long run" : "Stretch"}`,
  );
  expect(await editTask.run({ id, ...edit }, TEST_NOW)).toEqual({
    text: "Proposed. Nothing is changed until John confirms it.",
    proposal: { tool: "edit_task", input: { id, ...saved }, summary },
  });
});

it.each<[string, EditTask, string]>([
  [
    "a deliverable that isn't there",
    { deliverableId: 7 },
    "There is no deliverable with that number.",
  ],
  [
    "what the task has already",
    { title: "Long run", day: TODAY, deliverableId: 1 },
    "That changes nothing: the task is like that already.",
  ],
])("refuses %s", (_what, edit, message) => {
  expect(() => tool().run({ id: 1, ...edit }, TEST_NOW)).toThrow(message);
});

it("takes no edit without a title, a day or a deliverable", () => {
  expect(tool().input.safeParse({ id: 1 }).error?.issues).toMatchObject([
    { message: "Give a title, a day or a deliverableId" },
  ]);
});
