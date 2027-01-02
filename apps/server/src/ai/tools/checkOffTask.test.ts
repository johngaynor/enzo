import type { Day } from "@enzo/shared";
import { expect, it } from "vitest";
import { z } from "zod";
import type { Db } from "../../db/open.ts";
import { tasks } from "../../db/schema.ts";
import { openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { completeTaskTool, reopenTaskTool } from "./checkOffTask.ts";
import type { ChatTool } from "./tool.ts";

const TODAY = "2027-03-10";
const YESTERDAY = "2027-03-09";

type Saved = { day?: Day; doneOn?: Day };

it.each<[string, (db: Db) => ChatTool, Saved, Day | undefined, string]>([
  [
    "today's list",
    completeTaskTool,
    { day: TODAY },
    TODAY,
    'Mark the task "Long run" as done for Wed 10 Mar',
  ],
  [
    "yesterday's list",
    completeTaskTool,
    { day: YESTERDAY },
    YESTERDAY,
    'Mark the task "Long run" as done for Tue 9 Mar',
  ],
  [
    "a later day's list, which counts for today",
    completeTaskTool,
    { day: "2027-03-12" },
    "2027-03-12",
    'Mark the task "Long run" as done for Wed 10 Mar',
  ],
  [
    "no list, which counts for today",
    completeTaskTool,
    {},
    undefined,
    'Mark the task "Long run" as done for Wed 10 Mar',
  ],
  [
    "yesterday's list, when done for yesterday already",
    completeTaskTool,
    { day: YESTERDAY, doneOn: YESTERDAY },
    YESTERDAY,
    'Mark the task "Long run" as done for Tue 9 Mar',
  ],
  [
    "today's list",
    reopenTaskTool,
    { day: TODAY, doneOn: TODAY },
    TODAY,
    'Reopen the task "Long run"',
  ],
  ["no list", reopenTaskTool, { doneOn: TODAY }, undefined, 'Reopen the task "Long run"'],
])("proposes to check off a task on %s", async (_what, toolOf, saved, day, summary) => {
  const db = openTestDatabase();
  db.insert(tasks)
    .values({ title: "Long run", position: 0, ...saved })
    .run();
  const tool = toolOf(db);
  const input = { id: 1, ...(day && { day }) };

  expect(tool.status(input, TEST_NOW)).toBe("Proposing a change to Long run");
  expect(await tool.run(input, TEST_NOW)).toEqual({
    text: "Proposed. Nothing is changed until John confirms it.",
    proposal: { tool: tool.name, input, summary },
  });
});

// The move is made first, and the task is then no longer on the list that was checked.
it.each([completeTaskTool, reopenTaskTool])(
  "tells the model to leave out the day of a task that it also moves: %o",
  (toolOf) => {
    const { properties } = z.toJSONSchema(toolOf(openTestDatabase()).input);

    expect(properties?.day).toMatchObject({
      description: expect.stringContaining(
        "Leave it out for a task with no day, and for one that you propose to move in the same answer",
      ),
    });
  },
);
