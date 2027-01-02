import { expect, it } from "vitest";
import { addDeliverable } from "../../db/deliverables.ts";
import { addGoal } from "../../db/goals.ts";
import { addTask, saveTaskDoneOn } from "../../db/tasks.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { createTools } from "./index.ts";

/** The database has one goal, with a deliverable for each number, which says how many tasks it has. */
it.each<{ tool: string; tasksOfEach: number[]; title: string; summary: string }>([
  {
    tool: "delete_task",
    tasksOfEach: [1],
    title: "Long run",
    summary: 'Delete the task "Long run"',
  },
  {
    tool: "delete_deliverable",
    tasksOfEach: [0, 2],
    title: "Run 10 km",
    summary: 'Delete the deliverable "Run 10 km"',
  },
  {
    tool: "delete_deliverable",
    tasksOfEach: [1, 2],
    title: "Run 10 km",
    summary: 'Delete the deliverable "Run 10 km". Its 1 task stays, under no deliverable.',
  },
  {
    tool: "delete_deliverable",
    tasksOfEach: [4, 2],
    title: "Run 10 km",
    summary: 'Delete the deliverable "Run 10 km". Its 4 tasks stay, under no deliverable.',
  },
  {
    tool: "delete_goal",
    tasksOfEach: [],
    title: "Run a race",
    summary: 'Delete the goal "Run a race"',
  },
  {
    tool: "delete_goal",
    tasksOfEach: [0, 0, 0],
    title: "Run a race",
    summary: 'Delete the goal "Run a race", with its 3 deliverables',
  },
  {
    tool: "delete_goal",
    tasksOfEach: [2],
    title: "Run a race",
    summary:
      'Delete the goal "Run a race", with its 1 deliverable. Its 2 tasks stay, under no deliverable.',
  },
  {
    tool: "delete_goal",
    tasksOfEach: [0, 1, 0],
    title: "Run a race",
    summary:
      'Delete the goal "Run a race", with its 3 deliverables. Their 1 task stays, under no deliverable.',
  },
  {
    tool: "delete_goal",
    tasksOfEach: [4, 1, 2],
    title: "Run a race",
    summary:
      'Delete the goal "Run a race", with its 3 deliverables. Their 7 tasks stay, under no deliverable.',
  },
])("proposes, and says: $summary", async ({ tool: name, tasksOfEach, title, summary }) => {
  const db = openTestDatabase();
  addGoal(db, { title: "Run a race", targetDate: "2027-06-01" });
  const dates = { startDate: "2027-03-01", dueDate: "2027-04-15" };
  for (const count of tasksOfEach) {
    const { id } = addDeliverable(db, { title: "Run 10 km", goalId: 1, ...dates });
    for (let index = 0; index < count; index += 1) {
      const task = addTask(db, { title: "Long run", day: "2027-03-10", deliverableId: id });
      // The first is done, which counts as well.
      if (index === 0) {
        saveTaskDoneOn(db, task.id, "2027-03-10");
      }
    }
  }
  // These are under nothing that goes.
  addGoal(db, { title: "Learn to sail", targetDate: "2027-08-01" });
  addDeliverable(db, { title: "Rig a boat", goalId: 2, ...dates });
  addTask(db, { title: "Buy a rope", deliverableId: tasksOfEach.length + 1 });
  addTask(db, { title: "Stretch" });
  const tool = createTools(db).find((each) => each.name === name);

  expect(tool?.status({ id: 1 }, TEST_NOW)).toBe(`Proposing to delete ${title}`);
  expect(await tool?.run({ id: 1 }, TEST_NOW)).toEqual({
    text: "Proposed. Nothing is changed until John confirms it.",
    proposal: { tool: name, input: { id: 1 }, summary },
  });
});
