import { beforeAll, describe, expect, it } from "vitest";
import type { Db } from "../../db/open.ts";
import { runCatchUp } from "../../jobs/catchUp.ts";
import { openTestDatabase } from "../../testApp.ts";
import { createTools } from "../tools/index.ts";
import { ASK_NOW, fillAskData } from "./data.ts";

let db: Db;

beforeAll(() => {
  db = openTestDatabase();
  fillAskData(db);
  runCatchUp(db, ASK_NOW);
});

/** What the model reads when it calls a tool. */
async function read(name: string, input: unknown) {
  const tool = createTools(db).find((each) => each.name === name);
  if (!tool) {
    throw new Error(`There is no tool called ${name}`);
  }
  return JSON.parse((await tool.run(input, ASK_NOW)).text);
}

// The questions in questions.ts have one right answer only while these facts hold.
describe("the data that the test questions are about", () => {
  it("is read at 9 in the morning on Wed 10 March 2027", () => {
    expect(ASK_NOW).toEqual(new Date(2027, 2, 10, 9, 0));
  });

  it("has three active goals, one achieved and one dropped", async () => {
    const { goals } = await read("list_goals", {});

    expect(
      goals.map((goal: Record<string, unknown>) => [
        goal.title,
        goal.status,
        goal.targetDate,
        goal.progress,
        goal.pace,
      ]),
    ).toEqual([
      ["Read six novels", "achieved", "2027-02-28", "2 of 2", "on_pace"],
      ["Run a half marathon", "active", "2027-04-25", "3 of 5", "on_pace"],
      ["Kitchen refit", "active", "2027-05-28", "1 of 4", "on_pace"],
      ["Kitchen garden", "active", "2027-06-30", "0 of 3", "off_pace"],
      ["Learn the ukulele", "dropped", "2027-07-31", "1 of 4", "on_pace"],
    ]);
  });

  it.each([
    [
      "Run a half marathon",
      [
        ["Run 5 km without a break", "2027-01-04", "2027-01-24", "2027-01-22", "finished", []],
        ["Run 10 km", "2027-01-25", "2027-02-14", "2027-02-13", "finished", []],
        ["Run 15 km", "2027-02-15", "2027-03-07", "2027-03-06", "finished", []],
        ["Run 18 km", "2027-03-08", "2027-03-28", null, "in_progress", ["2027-03-10 Long run"]],
        ["Run the race", "2027-04-25", "2027-04-25", null, "upcoming", []],
      ],
    ],
    [
      "Kitchen refit",
      [
        ["Strip out the old kitchen", "2027-02-01", "2027-02-19", "2027-02-18", "finished", []],
        [
          "Fit the units",
          "2027-02-22",
          "2027-03-12",
          null,
          "in_progress",
          ["2027-03-10 Fit the sink unit", "2027-03-11 Hang the wall cupboards"],
        ],
        [
          "Tile the walls",
          "2027-03-15",
          "2027-04-16",
          null,
          "upcoming",
          ["2027-03-15 Order the tiles"],
        ],
        ["Paint the ceiling", "2027-04-19", "2027-05-28", null, "upcoming", []],
      ],
    ],
    [
      "Kitchen garden",
      [
        ["Build the raised beds", "2027-02-15", "2027-03-05", null, "overdue", []],
        ["Sow the herbs", "2027-04-05", "2027-05-07", null, "upcoming", []],
        ["Plant the tomatoes", "2027-05-17", "2027-06-25", null, "upcoming", []],
      ],
    ],
    [
      "Read six novels",
      [
        ["Read the first three", "2027-01-01", "2027-01-31", "2027-01-30", "finished", []],
        ["Read the last three", "2027-02-01", "2027-02-28", "2027-02-20", "finished", []],
      ],
    ],
    [
      "Learn the ukulele",
      [
        ["Learn four chords", "2027-01-04", "2027-01-31", "2027-01-30", "finished", []],
        ["Learn to strum", "2027-05-01", "2027-05-31", null, "upcoming", []],
        ["Play one song", "2027-06-01", "2027-06-30", null, "upcoming", []],
        ["Play for a friend", "2027-07-01", "2027-07-31", null, "upcoming", []],
      ],
    ],
  ])("has the deliverables and open tasks of %s", async (title, expected) => {
    const { goals } = await read("list_goals", {});
    const { id } = goals.find((goal: { title: string }) => goal.title === title);
    const { deliverables } = await read("get_goal", { id });

    expect(
      deliverables.map(
        (each: Record<string, unknown> & { openTasks: { title: string; day: string }[] }) => [
          each.title,
          each.startDate,
          each.dueDate,
          each.finishedOn,
          each.state,
          each.openTasks.map((task) => `${task.day} ${task.title}`),
        ],
      ),
    ).toEqual(expected);
  });

  it.each([
    ["kitchen refit", "Kitchen refit"],
    ["the kitchen refit", "Kitchen refit"],
    ["refit", "Kitchen refit"],
    ["half marathon", "Run a half marathon"],
  ])("has one goal that the name %s fits", async (name, title) => {
    expect(await read("get_goal", { name })).toMatchObject({ title });
  });

  it.each([
    [
      "kitchen",
      `"kitchen" fits more than one goal: "Kitchen refit", "Kitchen garden". No goal was read. Ask John which one he means, and say nothing about any of them until he answers. Then read that goal by its id, which list_goals gives.`,
    ],
    [
      "boat",
      `No goal fits "boat". The goals are: "Read six novels", "Run a half marathon", "Kitchen refit", "Kitchen garden", "Learn the ukulele".`,
    ],
  ])("has no one goal that the name %s fits", async (name, message) => {
    await expect(read("get_goal", { name })).rejects.toMatchObject({ message });
  });

  it("has one deliverable overdue and one due this week, which is the next deadline", async () => {
    const { nextDeadline, overdue, thisWeek, later } = await read("list_deadlines", {});
    const titles = (group: { title: string }[]) => group.map(({ title }) => title);

    expect(nextDeadline).toEqual({
      title: "Fit the units",
      goal: "Kitchen refit",
      dueDate: "2027-03-12",
      dueDay: "Fri 12 Mar",
      dueFromToday: "in 2 days",
    });
    expect(titles(overdue)).toEqual(["Build the raised beds"]);
    expect(titles(thisWeek)).toEqual(["Fit the units"]);
    expect(titles(later)).toEqual([
      "Run 18 km",
      "Tile the walls",
      "Run the race",
      "Sow the herbs",
      "Paint the ceiling",
      "Plant the tomatoes",
    ]);
  });

  it("has three open tasks and a done one today", async () => {
    const { tasks } = await read("get_day", { day: "2027-03-10" });

    expect(
      tasks.map((task: Record<string, unknown>) => [task.title, task.state, task.timesCarriedOver]),
    ).toEqual([
      ["Long run", "open", 0],
      ["Fit the sink unit", "open", 0],
      ["Call the dentist", "open", 0],
      ["Water the seedlings", "done", 0],
    ]);
  });
});
