import { describe, expect, it } from "vitest";
import { taskMoves, tasks } from "../../db/schema.ts";
import { openTestDatabase } from "../../testApp.ts";
import { getDayTool } from "./getDay.ts";

const DAY = "2027-03-10";
const NEXT_DAY = "2027-03-11";
const MORNING = new Date(2027, 2, 11, 9, 0);
const NOON = new Date(2027, 2, 11, 12, 0);

/** A tool on a day with a task of each kind: done, open, carried over from it and carried over to it. */
function toolWithTasks() {
  const db = openTestDatabase();
  db.insert(tasks)
    .values([
      { title: "Stretch", day: DAY, doneOn: DAY, position: 0 },
      { title: "Book a massage", day: DAY, position: 1 },
      { title: "Run 5 km", day: NEXT_DAY, position: 2 },
      { title: "Buy shoes", day: DAY, doneOn: DAY, position: 3 },
      { title: "Call the bank", day: "2027-03-12", position: 4 },
    ])
    .run();
  const reason = "carry_over";
  db.insert(taskMoves)
    .values([
      { taskId: 3, fromDay: DAY, toDay: NEXT_DAY, reason, movedAt: "2027-03-11T05:00:00.000Z" },
      { taskId: 4, fromDay: "2027-03-09", toDay: DAY, reason, movedAt: "2027-03-10T05:00:00.000Z" },
    ])
    .run();
  return getDayTool(db);
}

const asSeenOnDay = (carriedOver: "open" | "carried_over") => [
  { id: 1, title: "Stretch", state: "done", doneOn: DAY, nowOn: DAY, timesCarriedOver: 0 },
  { id: 2, title: "Book a massage", state: "open", doneOn: null, nowOn: DAY, timesCarriedOver: 0 },
  {
    id: 3,
    title: "Run 5 km",
    state: carriedOver,
    doneOn: null,
    nowOn: NEXT_DAY,
    timesCarriedOver: 0,
  },
  { id: 4, title: "Buy shoes", state: "done", doneOn: DAY, nowOn: DAY, timesCarriedOver: 1 },
];

describe("get_day", () => {
  it.each([
    ["the day before, while it is open", DAY, MORNING, asSeenOnDay("open")],
    ["the day before, once it is frozen", DAY, NOON, asSeenOnDay("carried_over")],
    [
      "the day a task was carried over to",
      NEXT_DAY,
      MORNING,
      [
        {
          id: 3,
          title: "Run 5 km",
          state: "open",
          doneOn: null,
          nowOn: NEXT_DAY,
          timesCarriedOver: 1,
        },
      ],
    ],
  ])("gives only the day's tasks: %s", async (_what, day, now, expected) => {
    const { text } = await toolWithTasks().run({ day }, now);

    expect(JSON.parse(text)).toEqual({ day, tasks: expected });
  });

  it("leaves out a task done on the day that isn't on its list, and tells the model so", async () => {
    const db = openTestDatabase();
    db.insert(tasks)
      .values([
        { title: "Buy shoes", doneOn: DAY, position: 0 },
        { title: "Call the bank", day: "2027-03-12", doneOn: DAY, position: 0 },
      ])
      .run();
    const tool = getDayTool(db);

    expect(JSON.parse((await tool.run({ day: DAY }, MORNING)).text).tasks).toEqual([]);
    expect(tool.description).toContain(
      "A task that was done on this day but is planned for another, or for none, isn't on this list, so the list may not hold everything done that day.",
    );
  });

  it("names the day as Enzo writes it", async () => {
    const tool = toolWithTasks();

    expect(tool.status({ day: DAY }, MORNING)).toBe("Reading your tasks for Wed 10 Mar");
    expect((await tool.run({ day: DAY }, MORNING)).source).toBe("your tasks for Wed 10 Mar");
  });
});
