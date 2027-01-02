import { expect, it } from "vitest";
import { goals } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { createGoalTool, dropGoalTool, editGoalTool, restoreGoalTool } from "./goalChanges.ts";

const CHANGING = "Proposing a change to Run a half marathon";

it.each([
  {
    makeTool: createGoalTool,
    input: { title: "Read 12 books", targetDate: "2028-01-05" },
    status: "Proposing a new goal",
    summary: 'Add the goal "Read 12 books", for 5 Jan 2028',
  },
  {
    makeTool: editGoalTool,
    input: { id: 1, title: "Run a marathon" },
    status: CHANGING,
    summary: 'Rename the goal "Run a half marathon" to "Run a marathon"',
  },
  {
    makeTool: editGoalTool,
    input: { id: 1, targetDate: "2028-07-01" },
    status: CHANGING,
    summary: 'Move the goal "Run a half marathon" from 1 Jun 2027 to 1 Jul 2028',
  },
  {
    makeTool: editGoalTool,
    input: { id: 1, why: null },
    status: CHANGING,
    summary: 'Change why the goal "Run a half marathon" matters',
  },
  {
    // The title is the one that it has, so it isn't a change, and isn't saved.
    makeTool: editGoalTool,
    input: { id: 1, title: "Run a half marathon", targetDate: "2027-07-01", why: "To win" },
    saves: { id: 1, targetDate: "2027-07-01", why: "To win" },
    status: CHANGING,
    summary:
      'Move the goal "Run a half marathon" from 1 Jun 2027 to 1 Jul 2027 and change why it matters',
  },
  {
    makeTool: editGoalTool,
    input: { id: 1, title: "Run a marathon", targetDate: "2027-07-01", why: "To win" },
    status: CHANGING,
    summary:
      'Rename the goal "Run a half marathon" to "Run a marathon", move it from 1 Jun 2027 to 1 Jul 2027 and change why it matters',
  },
  {
    makeTool: dropGoalTool,
    input: { id: 1 },
    status: CHANGING,
    summary: 'Drop the goal "Run a half marathon"',
  },
  {
    makeTool: restoreGoalTool,
    input: { id: 2 },
    status: "Proposing a change to Learn the ukulele",
    summary: 'Restore the goal "Learn the ukulele"',
  },
])("proposes, and says: $summary", async ({ makeTool, input, saves, status, summary }) => {
  const db = openTestDatabase();
  db.insert(goals)
    .values([
      { title: "Run a half marathon", why: "To feel strong", targetDate: "2027-06-01" },
      { title: "Learn the ukulele", targetDate: "2027-09-01", droppedAt: TEST_NOW.toISOString() },
    ])
    .run();
  const tool = makeTool(db);

  expect(tool.status(input, TEST_NOW)).toBe(status);
  expect(await tool.run(input, TEST_NOW)).toEqual({
    text: "Proposed. Nothing is changed until John confirms it.",
    proposal: { tool: tool.name, input: saves ?? input, summary },
  });
});
