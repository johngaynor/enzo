import { expect, it } from "vitest";
import { deliverables, goals } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import {
  createDeliverableTool,
  editDeliverableTool,
  finishDeliverableTool,
  reopenDeliverableTool,
} from "./deliverableChanges.ts";

const CHANGING = "Proposing a change to Run 10 km";

it.each([
  {
    makeTool: createDeliverableTool,
    input: { title: "Join a club", goalId: 2, startDate: "2027-03-10", dueDate: "2028-01-05" },
    status: "Proposing a new deliverable",
    summary:
      'Add the deliverable "Join a club" to the goal "Learn to sail", from 10 Mar to 5 Jan 2028',
  },
  {
    makeTool: editDeliverableTool,
    input: { id: 1, title: "Run 12 km" },
    status: CHANGING,
    summary: 'Rename the deliverable "Run 10 km" to "Run 12 km"',
  },
  {
    makeTool: editDeliverableTool,
    input: { id: 1, goalId: 2 },
    status: CHANGING,
    summary: 'Move the deliverable "Run 10 km" to the goal "Learn to sail"',
  },
  {
    makeTool: editDeliverableTool,
    input: { id: 1, startDate: "2027-03-08" },
    status: CHANGING,
    summary: 'Move the deliverable "Run 10 km" to 8 Mar until 15 Apr',
  },
  {
    makeTool: editDeliverableTool,
    input: { id: 1, dueDate: "2028-01-05" },
    status: CHANGING,
    summary: 'Move the deliverable "Run 10 km" to 1 Mar until 5 Jan 2028',
  },
  {
    makeTool: editDeliverableTool,
    input: { id: 1, notes: "By the river" },
    status: CHANGING,
    summary: 'Change the notes of the deliverable "Run 10 km"',
  },
  {
    // The goal and the start date are those that it has, so they aren't changes, and aren't saved.
    makeTool: editDeliverableTool,
    input: {
      id: 1,
      goalId: 1,
      startDate: "2027-03-01",
      dueDate: "2027-04-30",
      notes: "By the river",
    },
    saves: { id: 1, dueDate: "2027-04-30", notes: "By the river" },
    status: CHANGING,
    summary: 'Move the deliverable "Run 10 km" to 1 Mar until 30 Apr and change its notes',
  },
  {
    makeTool: editDeliverableTool,
    input: { id: 1, title: "Run 12 km", goalId: 2, dueDate: "2027-04-30", notes: "By the river" },
    status: CHANGING,
    summary:
      'Rename the deliverable "Run 10 km" to "Run 12 km", move it to the goal "Learn to sail", move it to 1 Mar until 30 Apr and change its notes',
  },
  {
    makeTool: finishDeliverableTool,
    input: { id: 1 },
    status: CHANGING,
    summary: 'Finish the deliverable "Run 10 km"',
  },
  {
    makeTool: reopenDeliverableTool,
    input: { id: 2 },
    status: "Proposing a change to Rig a boat",
    summary: 'Reopen the deliverable "Rig a boat"',
  },
])("proposes, and says: $summary", async ({ makeTool, input, saves, status, summary }) => {
  const db = openTestDatabase();
  db.insert(goals)
    .values([
      { title: "Run a half marathon", targetDate: "2027-06-01" },
      { title: "Learn to sail", targetDate: "2027-08-01" },
    ])
    .run();
  const dates = { startDate: "2027-03-01", dueDate: "2027-04-15" };
  db.insert(deliverables)
    .values([
      { goalId: 1, title: "Run 10 km", ...dates },
      { goalId: 2, title: "Rig a boat", ...dates, finishedOn: "2027-03-10" },
    ])
    .run();
  const tool = makeTool(db);

  expect(tool.status(input, TEST_NOW)).toBe(status);
  expect(await tool.run(input, TEST_NOW)).toEqual({
    text: "Proposed. Nothing is changed until John confirms it.",
    proposal: { tool: tool.name, input: saves ?? input, summary },
  });
});
