import type { DayList, GoalDetail, GoalWithStatus } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readEveryTable } from "../../db/export.ts";
import type { Db } from "../../db/open.ts";
import { deliverables, goals, tasks } from "../../db/schema.ts";
import { fromToday } from "../../domain/dayWords.ts";
import { buildTestApp, openTestDatabase, TEST_NOW } from "../../testApp.ts";
import { answerQuestion } from "../chat.ts";
import { createScriptedModel } from "../model/scripted.ts";
import { createTools, toolsFor } from "./index.ts";
import { defineChatTool } from "./tool.ts";

const TODAY = "2027-03-10";

/** A good input for every tool. A new tool needs one here. */
const INPUTS: Record<string, unknown> = {
  list_goals: {},
  get_goal: { id: 1 },
  list_deadlines: {},
  get_day: { day: TODAY },
  create_goal: { title: "Read 12 books", targetDate: "2027-12-31" },
  edit_goal: { id: 1, targetDate: "2027-07-01" },
  drop_goal: { id: 1 },
  restore_goal: { id: 3 },
  delete_goal: { id: 1 },
  create_deliverable: { title: "Join a club", goalId: 2, startDate: TODAY, dueDate: "2027-05-01" },
  edit_deliverable: { id: 2, dueDate: "2027-04-01" },
  finish_deliverable: { id: 2 },
  reopen_deliverable: { id: 1 },
  delete_deliverable: { id: 2 },
  create_task: { title: "Book the physio", day: TODAY, deliverableId: 2 },
  edit_task: { id: 2, title: "Run 9 km", day: "2027-03-11", deliverableId: null },
  complete_task: { id: 2, day: TODAY },
  reopen_task: { id: 3, day: TODAY },
  delete_task: { id: 2 },
};

/** Made-up goals, deliverables and tasks, with a task left unfinished yesterday. */
function addRows(db: Db): void {
  db.insert(goals)
    .values([
      { title: "Run a half marathon", why: "To feel strong", targetDate: "2027-06-01" },
      { title: "Learn to sail", targetDate: "2027-03-01" },
      { title: "Learn the ukulele", targetDate: "2027-09-01", droppedAt: TEST_NOW.toISOString() },
    ])
    .run();
  const startDate = "2027-02-01";
  db.insert(deliverables)
    .values([
      { goalId: 1, title: "Run 5 km", startDate, dueDate: "2027-02-28", finishedOn: "2027-02-20" },
      { goalId: 1, title: "Run 10 km", startDate, dueDate: "2027-03-09" },
    ])
    .run();
  db.insert(tasks)
    .values([
      { title: "Run 4 km", deliverableId: 2, day: "2027-03-09", position: 0 },
      { title: "Run 8 km", deliverableId: 2, day: TODAY, position: 0 },
      { title: "Stretch", day: TODAY, doneOn: TODAY, position: 1 },
    ])
    .run();
}

function toolNamed(db: Db, name: string) {
  const tool = createTools(db).find((each) => each.name === name);
  if (!tool) {
    throw new Error(`There is no tool called ${name}`);
  }
  return tool;
}

/** What a tool gives for its good input, read back from its text. */
async function resultOf(db: Db, name: string) {
  const { text } = await toolNamed(db, name).run(INPUTS[name], TEST_NOW);
  return JSON.parse(text);
}

/** The name of every field in a result, at any depth. */
function fieldsIn(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.flatMap(fieldsIn);
  }
  if (value === null || typeof value !== "object") {
    return [];
  }
  return Object.entries(value).flatMap(([name, inner]) => [name, ...fieldsIn(inner)]);
}

const namesOf = (access: "read" | "write") =>
  createTools(openTestDatabase())
    .filter((tool) => tool.access === access)
    .map(({ name }) => name);

const READERS = namesOf("read");
const WRITERS = namesOf("write");

describe("createTools", () => {
  it("has four tools that read and fifteen that write, all about plans", () => {
    const marks = createTools(openTestDatabase()).map(({ name, access, data }) => ({
      name,
      access,
      data,
    }));

    expect(marks).toEqual([
      { name: "list_goals", access: "read", data: "plans" },
      { name: "get_goal", access: "read", data: "plans" },
      { name: "list_deadlines", access: "read", data: "plans" },
      { name: "get_day", access: "read", data: "plans" },
      { name: "create_goal", access: "write", data: "plans" },
      { name: "edit_goal", access: "write", data: "plans" },
      { name: "drop_goal", access: "write", data: "plans" },
      { name: "restore_goal", access: "write", data: "plans" },
      { name: "delete_goal", access: "write", data: "plans" },
      { name: "create_deliverable", access: "write", data: "plans" },
      { name: "edit_deliverable", access: "write", data: "plans" },
      { name: "finish_deliverable", access: "write", data: "plans" },
      { name: "reopen_deliverable", access: "write", data: "plans" },
      { name: "delete_deliverable", access: "write", data: "plans" },
      { name: "create_task", access: "write", data: "plans" },
      { name: "edit_task", access: "write", data: "plans" },
      { name: "complete_task", access: "write", data: "plans" },
      { name: "reopen_task", access: "write", data: "plans" },
      { name: "delete_task", access: "write", data: "plans" },
    ]);
  });

  // A tool that writes only proposes, so it is here too. Only the confirm route changes data.
  it.each([
    ...READERS.map((name) => ({ name, gives: "source" })),
    ...WRITERS.map((name) => ({ name, gives: "proposal" })),
  ])("changes no row when the model calls $name, and gives a $gives", async ({ name, gives }) => {
    const db = openTestDatabase();
    addRows(db);
    const before = readEveryTable(db);
    expect(INPUTS).toHaveProperty(name);

    toolNamed(db, name).status(INPUTS[name], TEST_NOW);
    const answer = await toolNamed(db, name).run(INPUTS[name], TEST_NOW);

    expect(Object.keys(answer).sort()).toEqual([gives, "text"].sort());
    expect(readEveryTable(db)).toEqual(before);
  });

  it.each(READERS)("tells the model what each field of %s means", async (name) => {
    const db = openTestDatabase();
    addRows(db);
    // `goals` only wraps the list, which the description is about.
    const fields = new Set(fieldsIn(await resultOf(db, name)).filter((field) => field !== "goals"));

    expect(fields.size).toBeGreaterThan(5);
    for (const field of fields) {
      expect(toolNamed(db, name).description).toMatch(new RegExp(`\\b${field}\\b`));
    }
  });

  // A goal that is over still has a pace, as in the API, and the screens don't show it.
  it.each(["list_goals", "get_goal"])(
    "tells the model in %s that only an active goal is on or off pace",
    (name) => {
      expect(toolNamed(openTestDatabase(), name).description).toContain(
        "Pace counts only while the status is active. A goal that is achieved, missed or dropped is neither on pace nor off pace, whatever its pace says.",
      );
    },
  );

  // The summary that John confirms names the text and doesn't show it, and no tool reads it.
  it.each([
    ["create_goal", "The proposal doesn't show the why, so write it in your answer."],
    ["create_deliverable", "The proposal doesn't show the notes, so write them in your answer."],
    [
      "edit_goal",
      "You can't read the why that is there, and a new one replaces all of it. The proposal doesn't show either, so write the new one in your answer, and say that the old one goes.",
    ],
    [
      "edit_deliverable",
      "You can't read the notes that are there, and new ones replace all of them. The proposal doesn't show either, so write the new ones in your answer, and say that the old ones go.",
    ],
  ])("has the model show John the text that %s writes", (name, says) => {
    expect(toolNamed(openTestDatabase(), name).description).toContain(says);
  });

  it("gives the same facts as the API", async () => {
    const { app, db } = await buildTestApp();
    addRows(db);
    const get = async (url: string) => (await app.inject({ method: "GET", url })).json();
    const asFacts = ({ id, title, status, targetDate, progress, pace }: GoalWithStatus) => ({
      id,
      title,
      status,
      targetDate,
      targetFromToday: fromToday(targetDate, TEST_NOW),
      progress: `${progress.finished} of ${progress.total}`,
      pace,
    });

    // The day goes first, since reading it carries yesterday's task over.
    const list: DayList = await get(`/api/days/${TODAY}`);
    const day = await resultOf(db, "get_day");
    expect(day.tasks).toHaveLength(3);
    expect(day.tasks).toEqual(
      list.tasks.map((task) => ({
        id: task.id,
        title: task.title,
        state: task.state,
        doneOn: task.doneOn,
        nowOn: task.day,
        timesCarriedOver: task.carryOverCount,
      })),
    );

    const all: GoalWithStatus[] = await get("/api/goals");
    expect(await resultOf(db, "list_goals")).toEqual({ goals: all.map(asFacts) });

    const goal: GoalDetail = await get("/api/goals/1");
    expect(await resultOf(db, "get_goal")).toMatchObject({
      ...asFacts(goal),
      deliverables: goal.deliverables.map(
        ({ id, title, startDate, dueDate, finishedOn, state }) => ({
          id,
          title,
          startDate,
          dueDate,
          finishedOn,
          state,
        }),
      ),
    });
    await app.close();
  });

  it.each([
    ["an unknown field", "list_goals", { status: "active" }, /^The input isn't valid: .*"status"/],
    ["an id that is text", "get_goal", { id: "1" }, /^The input isn't valid: id: .*number/],
    [
      "an id that no goal has",
      "get_goal",
      { id: 9 },
      /^There is no goal with that id\. list_goals gives the id of every goal\.$/,
    ],
    [
      "a name that no goal has",
      "get_goal",
      { name: "boat" },
      /^No goal fits "boat"\. The goals are: "Learn to sail", "Run a half marathon", "Learn the ukulele"\.$/,
    ],
    [
      "both an id and a name",
      "get_goal",
      { id: 1, name: "marathon" },
      /^The input isn't valid: Give either id or name, and not both\.$/,
    ],
    [
      "neither an id nor a name",
      "get_goal",
      {},
      /^The input isn't valid: Give either id or name, and not both\.$/,
    ],
    [
      "a day that isn't real",
      "get_day",
      { day: "2027-02-31" },
      /^The input isn't valid: day: A day is a real date written as YYYY-MM-DD$/,
    ],
  ])("tells the model what is wrong with %s", async (_what, tool, input, text) => {
    const db = openTestDatabase();
    addRows(db);
    const model = createScriptedModel([
      { toolRequests: [{ id: "a", tool, input }] },
      { text: ["I don't know."] },
    ]);
    const answer = answerQuestion({
      model,
      tools: createTools(db),
      instructions: "",
      conversation: [],
      question: "How is it going?",
      now: TEST_NOW,
      isAiOn: () => true,
      signal: new AbortController().signal,
      log: { error: (_details, message) => expect.fail(message) },
      recorder: { called: () => {}, answered: () => [] },
    });
    for await (const event of answer) {
      // A call that can't run has no status line.
      expect(event.type).not.toBe("status");
    }

    expect(model.requests[1]?.conversation.at(-1)).toEqual({
      from: "tools",
      results: [{ requestId: "a", text: expect.stringMatching(text), failed: true }],
    });
  });
});

describe("toolsFor", () => {
  it("gives a model that sends data out every tool, also create_task, but none that reads work", () => {
    const readHours = defineChatTool({
      name: "read_hours",
      description: "Reads made-up hours.",
      access: "read",
      data: "work",
      input: z.strictObject({}),
      status: () => "Reading your hours",
      run: () => ({ text: "40", source: "your hours" }),
    });
    const model = { ...createScriptedModel([{}]), sendsDataOut: true };
    const tools = createTools(openTestDatabase());

    expect(tools.map(({ name }) => name)).toContain("create_task");
    expect(toolsFor(model, [...tools, readHours])).toEqual(tools);
  });
});
