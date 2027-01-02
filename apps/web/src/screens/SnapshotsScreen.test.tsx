import {
  type DailySnapshot,
  type DailySnapshotContent,
  type Day,
  daysIn,
  freezesAt,
  type MonthlySnapshot,
  type MonthlySnapshotContent,
  type MonthlySnapshotWork,
  type Period,
  periodFreezesAt,
  periodOf,
  type QuarterlySnapshot,
  type QuarterlySnapshotContent,
  type WeeklySnapshot,
  type WeeklySnapshotContent,
  type WeeklySnapshotWork,
  type WorkSession,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { momentAt } from "../days.ts";
import { chatStatuses } from "../test/chatStatus.ts";
import { renderApp, type StubRequest } from "../test/renderApp.tsx";
import { textOf } from "../test/textOf.ts";

const empty: DailySnapshotContent = {
  counts: { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
  tasks: [],
  deliverablesFinished: [],
};

/** What the API gives for a day, with made-up content. */
function snapshot(
  day: Day,
  isFrozen: boolean,
  content: DailySnapshotContent = empty,
): DailySnapshot {
  return {
    kind: "daily",
    periodStart: day,
    isFrozen,
    freezesAt: freezesAt(day).toISOString(),
    content,
  };
}

const pathOf = (day: Day) => `/api/snapshots/daily/${day}`;

/** Tue 12 Jan, with the titles of the prototype. */
const january: DailySnapshotContent = {
  counts: { planned: 6, done: 4, carriedOver: 1, movedByHand: 1, deliverablesFinished: 0 },
  tasks: [
    {
      id: 1,
      title: "Run 5 miles",
      deliverable: { id: 34, title: "Complete a 10-mile run" },
      state: "done",
      toDay: null,
    },
    {
      id: 2,
      title: "Spanish lesson 14",
      deliverable: { id: 35, title: "Finish unit 2" },
      state: "carried_over",
      toDay: "2027-01-13",
    },
    {
      id: 3,
      title: "Write 600 words of chapter 3",
      deliverable: { id: 36, title: "Chapter 3 draft" },
      state: "done",
      toDay: null,
    },
    { id: 4, title: "Send the race entry form", deliverable: null, state: "done", toDay: null },
    {
      id: 5,
      title: "Order a desk lamp",
      deliverable: null,
      state: "moved_by_hand",
      toDay: "2027-01-14",
    },
    { id: 6, title: "Back up the laptop", deliverable: null, state: "done", toDay: null },
  ],
  deliverablesFinished: [],
};

/** Wed 10 Mar so far, with a task that is still open. */
const march: DailySnapshotContent = {
  counts: { planned: 2, done: 1, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
  tasks: [
    { id: 8, title: "Run 6 miles", deliverable: null, state: "done", toDay: null },
    { id: 9, title: "Call the dentist", deliverable: null, state: "open", toDay: null },
  ],
  deliverablesFinished: [],
};

/** The address that the API gives a week at, by its Monday. */
const weekPathOf = (monday: Day) => `/api/snapshots/weekly/${monday}`;

/**
 * What the API gives for the week that starts on this Monday, with made-up content.
 * `counts` has how many tasks were done and planned on each day, from Monday on.
 */
function week(
  monday: Day,
  isFrozen: boolean,
  counts: [done: number, planned: number][] = [],
  lists: Partial<WeeklySnapshotContent> = {},
  work: WeeklySnapshotWork | null = null,
): WeeklySnapshot {
  const period = periodOf("weekly", monday);
  const days = daysIn(period).map((day, index) => {
    const [done, planned] = counts[index] ?? [0, 0];
    return { day, done, planned };
  });
  const sum = (key: "done" | "planned") => days.reduce((total, day) => total + day[key], 0);
  return {
    kind: "weekly",
    periodStart: monday,
    isFrozen,
    freezesAt: periodFreezesAt(period).toISOString(),
    content: {
      counts: {
        planned: sum("planned"),
        done: sum("done"),
        deliverablesFinished: lists.deliverablesFinished?.length ?? 0,
      },
      days,
      deliverablesFinished: [],
      deliverablesMovedForward: [],
      deliverablesSlipped: [],
      ...lists,
    },
    work,
  };
}

/** 4 to 10 Jan, with the numbers of the prototype. */
const januaryWeek = week(
  "2027-01-04",
  true,
  [
    [5, 6],
    [5, 5],
    [4, 6],
    [4, 5],
    [5, 6],
    [4, 5],
    [4, 5],
  ],
  {
    deliverablesFinished: [
      { id: 31, title: "Buy race shoes", finishedOn: "2027-01-08" },
      { id: 32, title: "Chapter 2 draft", finishedOn: "2027-01-09" },
      // Reopened, and finished again on another day.
      { id: 31, title: "Buy race shoes", finishedOn: "2027-01-10" },
    ],
    deliverablesMovedForward: [
      { id: 34, title: "Complete a 10-mile run", tasksDone: 3 },
      { id: 36, title: "Chapter 3 draft", tasksDone: 1 },
      { id: 31, title: "Buy race shoes", tasksDone: 0 },
    ],
    deliverablesSlipped: [
      {
        id: 34,
        title: "Complete a 10-mile run",
        dueDateMoved: { from: "2027-02-07", to: "2027-02-14" },
        becameOverdueOn: null,
      },
      {
        id: 37,
        title: "Finish lessons 1 to 20",
        dueDateMoved: null,
        becameOverdueOn: "2027-01-10",
      },
      {
        id: 38,
        title: "Plan the spring",
        dueDateMoved: { from: "2026-12-31", to: "2027-01-09" },
        becameOverdueOn: "2027-01-10",
      },
    ],
  },
);

/** The address that the API gives a month at, by its 1st. */
const monthPathOf = (first: Day) => `/api/snapshots/monthly/${first}`;

/** What the API gives for the month that starts on this day, with made-up content. */
function month(
  first: Day,
  isFrozen: boolean,
  lists: Partial<MonthlySnapshotContent> = {},
  work: MonthlySnapshotWork | null = null,
): MonthlySnapshot {
  const due = lists.deliverablesDue ?? [];
  return {
    kind: "monthly",
    periodStart: first,
    isFrozen,
    freezesAt: periodFreezesAt(periodOf("monthly", first)).toISOString(),
    content: {
      counts: {
        due: due.length,
        delivered: due.filter(({ finishedOn }) => finishedOn !== null).length,
      },
      deliverablesDue: due,
      dueDatesMoved: [],
      goals: [],
      ...lists,
    },
    work,
  };
}

/** January, with the titles of the prototype, and two goals that have no deliverables. */
const januaryLists: Partial<MonthlySnapshotContent> = {
  deliverablesDue: [
    { id: 30, title: "Build a 10 km base", dueDate: "2027-01-03", finishedOn: "2027-01-02" },
    { id: 32, title: "Chapter 2 draft", dueDate: "2027-01-09", finishedOn: "2027-01-09" },
    { id: 31, title: "Buy race shoes", dueDate: "2027-01-10", finishedOn: "2027-01-08" },
    { id: 37, title: "Finish lessons 1 to 20", dueDate: "2027-01-10", finishedOn: null },
    { id: 39, title: "Clear the spare room", dueDate: "2027-01-14", finishedOn: null },
    { id: 36, title: "Chapter 3 draft", dueDate: "2027-01-19", finishedOn: null },
  ],
  dueDatesMoved: [
    { id: 34, title: "Complete a 10-mile run", from: "2027-02-07", to: "2027-02-14" },
    { id: 36, title: "Chapter 3 draft", from: "2027-01-12", to: "2027-01-19" },
    { id: 39, title: "Clear the spare room", from: "2027-01-31", to: "2027-01-14" },
  ],
  goals: [
    {
      id: 3,
      title: "Renew the passport",
      targetDate: "2027-02-20",
      status: "dropped",
      progress: { finished: 0, total: 0 },
      pace: null,
    },
    {
      id: 5,
      title: "Run a half marathon",
      targetDate: "2027-03-28",
      status: "active",
      progress: { finished: 2, total: 5 },
      pace: "on_pace",
    },
    {
      id: 6,
      title: "Plant the garden",
      targetDate: "2027-04-30",
      status: "active",
      progress: { finished: 0, total: 0 },
      pace: null,
    },
    {
      id: 2,
      title: "Pass the Spanish B1 exam",
      targetDate: "2027-06-12",
      status: "active",
      progress: { finished: 1, total: 5 },
      pace: "off_pace",
    },
  ],
};

/** The address that the API gives a quarter at, by its first day. */
const quarterPathOf = (first: Day) => `/api/snapshots/quarterly/${first}`;

/** What the API gives for the quarter that starts on this day, with made-up content. */
function quarter(
  first: Day,
  isFrozen: boolean,
  { goals = [], counts }: Partial<QuarterlySnapshotContent> = {},
): QuarterlySnapshot {
  const count = (status: string) => goals.filter((goal) => goal.status === status).length;
  return {
    kind: "quarterly",
    periodStart: first,
    isFrozen,
    freezesAt: periodFreezesAt(periodOf("quarterly", first)).toISOString(),
    content: {
      counts: counts ?? {
        achieved: count("achieved"),
        missed: count("missed"),
        dropped: count("dropped"),
        active: count("active"),
        changed: goals.filter(({ targetDateChanged }) => targetDateChanged !== null).length,
      },
      goals,
    },
  };
}

/** October to December 2026, with the goals of the prototype. */
const autumnGoals: QuarterlySnapshotContent["goals"] = [
  {
    id: 1,
    title: "Read 12 books in 2026",
    targetDate: "2026-12-31",
    status: "achieved",
    endedOn: "2026-12-28",
    targetDateChanged: null,
    progressAtStart: { finished: 9, total: 12 },
    progressAtEnd: { finished: 12, total: 12 },
  },
  {
    id: 5,
    title: "Run a half marathon",
    targetDate: "2027-03-28",
    status: "active",
    endedOn: null,
    targetDateChanged: { from: "2027-03-14", to: "2027-03-28" },
    progressAtStart: { finished: 0, total: 5 },
    progressAtEnd: { finished: 1, total: 5 },
  },
  {
    id: 4,
    title: "Finish the first draft of the book",
    targetDate: "2027-04-30",
    status: "active",
    endedOn: null,
    targetDateChanged: null,
    progressAtStart: { finished: 1, total: 7 },
    progressAtEnd: { finished: 2, total: 7 },
  },
  {
    id: 2,
    title: "Pass the Spanish B1 exam",
    targetDate: "2027-06-12",
    status: "active",
    endedOn: null,
    targetDateChanged: null,
    progressAtStart: { finished: 0, total: 5 },
    progressAtEnd: { finished: 1, total: 5 },
  },
  {
    id: 7,
    title: "Learn to sail",
    targetDate: "2027-08-31",
    status: "dropped",
    endedOn: "2026-11-15",
    targetDateChanged: null,
    progressAtStart: { finished: 0, total: 3 },
    progressAtEnd: { finished: 0, total: 3 },
  },
];

/** January to March 2027 so far, on 10 March. */
const winter: QuarterlySnapshotContent = {
  // No two are the same, so that none can stand in another's place. They aren't counted from the goals.
  counts: { achieved: 2, missed: 1, dropped: 3, changed: 4, active: 5 },
  goals: [
    {
      id: 3,
      title: "Renew the passport",
      targetDate: "2027-02-20",
      status: "missed",
      endedOn: "2027-02-20",
      targetDateChanged: null,
      progressAtStart: { finished: 0, total: 0 },
      progressAtEnd: { finished: 0, total: 0 },
    },
    {
      id: 5,
      title: "Run a half marathon",
      targetDate: "2027-03-28",
      status: "active",
      endedOn: null,
      targetDateChanged: { from: "2027-04-04", to: "2027-03-28" },
      progressAtStart: { finished: 1, total: 5 },
      progressAtEnd: { finished: 3, total: 5 },
    },
    {
      id: 6,
      title: "Plant the garden",
      targetDate: "2027-04-30",
      status: "achieved",
      endedOn: "2027-03-02",
      targetDateChanged: null,
      progressAtStart: { finished: 0, total: 2 },
      progressAtEnd: { finished: 2, total: 2 },
    },
  ],
};

const texts = (elements: Iterable<Element>) => [...elements].map((element) => element.textContent);

/** What the record on the page says, part by part. */
async function readRecord() {
  const article = await screen.findByRole("article");
  const linesOf = (figure: Element | null) => texts(figure?.querySelectorAll("span") ?? []);
  return {
    article,
    headline: linesOf(article.querySelector('[data-slot="figure"]')),
    mark: article.querySelector('[data-slot="frozen-mark"]')?.textContent,
    figures: [...article.querySelectorAll('[data-slot="figure-row"] > *')].map(linesOf),
    // Each list: its title, then its rows, or the sentence that stands in their place.
    lists: [...article.querySelectorAll('[data-slot="fact-list"]')].map((list) => ({
      title: list.querySelector("h2")?.textContent,
      rows: [...list.querySelectorAll("li")].map((row) => texts(row.children)),
      empty: list.querySelector("p")?.textContent,
    })),
  };
}

const nothingFinished = {
  title: "Deliverables finished",
  rows: [],
  empty: "– No deliverables finished",
};

const titles = () => texts(document.querySelectorAll("h1"));

const BEFORE = "Show the day before";
const AFTER = "Show the day after";
const WEEK_BEFORE = "Show the week before";
const WEEK_AFTER = "Show the week after";
const MONTH_BEFORE = "Show the month before";
const MONTH_AFTER = "Show the month after";
const QUARTER_BEFORE = "Show the quarter before";
const QUARTER_AFTER = "Show the quarter after";

/** What nothing in a record may be, but for a table, which takes the focus to scroll. */
const CONTROLS = "a, button, input, select, textarea, [tabindex], [contenteditable]";

/** The goals of a month or a quarter: their heading, and the table's rows with its headings first. */
function readGoals(article: Element) {
  return {
    title: article.querySelector('[data-slot="frozen-record-title"]')?.textContent,
    rows: [...article.querySelectorAll("tr")].map((row) => texts(row.children)),
  };
}

/** What `readGoals` gives for `januaryLists`. */
const januaryGoals = {
  title: "Goals",
  rows: [
    ["Goal", "Progress", "Pace", "Target date"],
    ["Renew the passport", "–", "Dropped", "20 Feb"],
    ["Run a half marathon", "2/5", "On pace", "28 Mar"],
    ["Plant the garden", "–", "–", "30 Apr"],
    ["Pass the Spanish B1 exam", "1/5", "Off pace", "12 Jun"],
  ],
};

/** The week's bars: what a screen reader hears, and the day that is marked as today. */
function readBars(article: Element) {
  const marked = article.querySelector('[data-slot="day-bars-today"]');
  return {
    title: article.querySelector('[data-slot="frozen-record-title"]')?.textContent,
    label: article.querySelector('[data-slot="day-bars"]')?.getAttribute("aria-label"),
    today: marked
      ?.closest('[data-slot="day-bars-day"]')
      ?.querySelector('[data-slot="day-bars-name"]')?.textContent,
  };
}

/** The day or the longer period that stands between the two steps. */
const steppedTo = () => document.querySelector('[data-slot="stepper"]')?.textContent;

/** The labels of the tabs that are picked. */
const pickedTabs = () => texts(document.querySelectorAll('[aria-pressed="true"]'));

const kinds = [
  { kind: "weekly", tab: "Weekly", sentence: "No snapshot of 11 to 17 Jan." },
  { kind: "monthly", tab: "Monthly", sentence: "No snapshot of January 2027." },
  { kind: "quarterly", tab: "Quarterly", sentence: "No snapshot of Jan to Mar 2027." },
];

/** A period that a test steps to, with its name where the record writes it unlike the stepper. */
type Stop = { period: Day; shown: string; named?: string };
const nameOf = ({ shown, named = shown }: Stop) => named;

afterEach(() => {
  vi.useRealTimers();
});

describe("the Snapshots screen", () => {
  it("shows a frozen day as the API gives it, with nothing to press", async () => {
    const { server } = renderApp({
      path: "/snapshots?period=2027-01-12",
      answers: { [pathOf("2027-01-12")]: snapshot("2027-01-12", true, january) },
    });

    const record = await readRecord();
    expect(titles()).toEqual(["Snapshots"]);
    expect(screen.getByText("Saved by Enzo when each period ends")).toBeTruthy();
    expect(record.article.classList).toContain("bg-surface-frozen");
    expect(record.headline).toEqual(["Daily snapshot · Tue 12 Jan", "4 of 6", "tasks done"]);
    expect(record.mark).toBe("Frozen Wed 13 Jan, 12:00");
    expect(record.figures).toEqual([
      ["6", "Tasks planned"],
      ["4", "Tasks done"],
      ["1", "Carried over"],
      ["1", "Moved by hand"],
      ["–", "Deliverables finished"],
    ]);
    expect(record.lists).toEqual([
      {
        title: "Done",
        rows: [
          ["Run 5 miles", "Complete a 10-mile run"],
          ["Write 600 words of chapter 3", "Chapter 3 draft"],
          ["Send the race entry form"],
          ["Back up the laptop"],
        ],
      },
      {
        title: "Carried over or moved",
        rows: [
          ["Spanish lesson 14", "Carried over to Wed 13 Jan"],
          ["Order a desk lamp", "Moved to Thu 14 Jan"],
        ],
      },
      nothingFinished,
    ]);
    expect(record.article.querySelectorAll(CONTROLS)).toHaveLength(0);
    expect(server.requests.map((request) => request.path)).toEqual([
      pathOf("2027-01-12"),
      "/api/settings",
    ]);
  });

  it("names the goal of a finished deliverable, and a task moved to no day", async () => {
    renderApp({
      path: "/snapshots?period=2027-01-09",
      answers: {
        [pathOf("2027-01-09")]: snapshot("2027-01-09", true, {
          counts: { planned: 1, done: 0, carriedOver: 0, movedByHand: 1, deliverablesFinished: 1 },
          tasks: [
            {
              id: 5,
              title: "Order a desk lamp",
              deliverable: null,
              state: "moved_by_hand",
              toDay: null,
            },
          ],
          deliverablesFinished: [
            {
              id: 31,
              title: "Buy race shoes",
              dueDate: "2027-01-10",
              goal: { id: 5, title: "Run a half marathon" },
            },
          ],
        }),
      },
    });

    const { headline, lists } = await readRecord();
    expect(headline[1]).toBe("0 of 1");
    expect(lists).toEqual([
      { title: "Done", rows: [], empty: "– No tasks done" },
      { title: "Carried over or moved", rows: [["Order a desk lamp", "Moved to unplanned"]] },
      { title: "Deliverables finished", rows: [["Buy race shoes", "Run a half marathon"]] },
    ]);
  });

  it("shows dashes for a day with nothing on it", async () => {
    renderApp({
      path: "/snapshots?period=2026-12-31",
      answers: { [pathOf("2026-12-31")]: snapshot("2026-12-31", true) },
    });

    const { headline, figures, lists } = await readRecord();
    expect(headline).toEqual(["Daily snapshot · Thu 31 Dec 2026", "–", "tasks done"]);
    expect(figures.map(([value]) => value)).toEqual(["–", "–", "–", "–", "–"]);
    expect(lists).toEqual([
      { title: "Done", rows: [], empty: "– No tasks done" },
      {
        title: "Carried over or moved",
        rows: [],
        empty: "– No tasks carried over or moved",
      },
      nothingFinished,
    ]);
  });

  it.each([
    "/snapshots",
    "/snapshots?period=abc",
    "/snapshots?period=2027-02-30",
    "/snapshots?period=",
    "/snapshots?kind=abc",
    "/snapshots?kind=",
  ])("shows the current day so far at %s", async (path) => {
    const { server } = renderApp({
      path,
      now: new Date(2027, 2, 10, 9, 0),
      answers: { [pathOf("2027-03-10")]: snapshot("2027-03-10", false, march) },
    });

    const record = await readRecord();
    expect(titles()).toEqual(["Snapshots"]);
    expect(pickedTabs()).toEqual(["Daily"]);
    expect(record.article.classList).toContain("bg-card");
    expect(record.article.classList).not.toContain("bg-surface-frozen");
    expect(record.headline).toEqual(["Daily snapshot · Wed 10 Mar", "1 of 2", "tasks done"]);
    expect(record.mark).toBe("Not yet frozen. Freezes Thu 11 Mar, 12:00");
    expect(record.figures).toEqual([
      ["2", "Tasks planned"],
      ["1", "Tasks done"],
      ["–", "Carried over"],
      ["–", "Moved by hand"],
      ["–", "Deliverables finished"],
    ]);
    // The open task is in no list.
    expect(record.lists).toEqual([
      { title: "Done", rows: [["Run 6 miles"]] },
      { title: "Carried over or moved", rows: [], empty: "– No tasks carried over or moved" },
      nothingFinished,
    ]);
    expect(new Set(server.requests.map((request) => request.path))).toEqual(
      new Set([pathOf("2027-03-10"), "/api/settings"]),
    );
  });

  it("shows a frozen week as the API gives it, asked for by its Monday, with nothing to press", async () => {
    const { server } = renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-06",
      answers: { [weekPathOf("2027-01-04")]: januaryWeek, "/api/settings": [] },
    });

    const record = await readRecord();
    expect(titles()).toEqual(["Snapshots"]);
    expect(pickedTabs()).toEqual(["Weekly"]);
    expect(steppedTo()).toBe("4 to 10 Jan");
    expect(record.article.classList).toContain("bg-surface-frozen");
    expect(record.headline).toEqual(["Weekly snapshot · 4 to 10 Jan", "31 of 38", "tasks done"]);
    expect(record.mark).toBe("Frozen Mon 11 Jan, 12:00");
    expect(readBars(record.article)).toEqual({
      title: "Tasks by day",
      label:
        "Tasks done out of tasks planned: Mon 4 Jan 5 of 6, Tue 5 Jan 5 of 5, Wed 6 Jan 4 of 6, " +
        "Thu 7 Jan 4 of 5, Fri 8 Jan 5 of 6, Sat 9 Jan 4 of 5, Sun 10 Jan 4 of 5",
      today: undefined,
    });
    expect(record.lists).toEqual([
      {
        title: "Deliverables finished",
        rows: [
          ["Buy race shoes", "Fri 8 Jan"],
          ["Chapter 2 draft", "Sat 9 Jan"],
          ["Buy race shoes", "Sun 10 Jan"],
        ],
      },
      {
        title: "Moved forward",
        rows: [
          ["Complete a 10-mile run", "3 tasks done"],
          ["Chapter 3 draft", "1 task done"],
          ["Buy race shoes", "Finished"],
        ],
      },
      {
        title: "Slipped",
        rows: [
          ["Complete a 10-mile run", "Due 7 Feb to 14 Feb +7 days"],
          ["Finish lessons 1 to 20", "Became overdue Sun 10 Jan"],
          ["Plan the spring", "Became overdue Sun 10 Jan · Due 31 Dec 2026 to 9 Jan +9 days"],
        ],
      },
    ]);
    expect(record.article.querySelectorAll(CONTROLS)).toHaveLength(0);
    expect(server.requests.map((request) => request.path)).toEqual([
      weekPathOf("2027-01-04"),
      "/api/settings",
    ]);
  });

  it("shows a dash and three sentences for a week with nothing in it", async () => {
    renderApp({
      path: "/snapshots?kind=weekly&period=2026-12-28",
      answers: { [weekPathOf("2026-12-28")]: week("2026-12-28", true) },
    });

    const { headline, lists } = await readRecord();
    expect(headline).toEqual(["Weekly snapshot · 28 Dec 2026 to 3 Jan", "–", "tasks done"]);
    expect(lists).toEqual([
      nothingFinished,
      { title: "Moved forward", rows: [], empty: "– No deliverables moved forward" },
      { title: "Slipped", rows: [], empty: "– No deliverables slipped" },
    ]);
  });

  it.each([
    "/snapshots?kind=weekly",
    "/snapshots?kind=weekly&period=2027-03-14",
    "/snapshots?kind=weekly&period=abc",
    // Weeks with days that can't be written.
    "/snapshots?kind=weekly&period=0000-05-01",
    "/snapshots?kind=weekly&period=9999-12-27",
  ])("shows the current week so far at %s", async (path) => {
    const { server } = renderApp({
      path,
      answers: {
        [weekPathOf("2027-03-08")]: week("2027-03-08", false, [
          [2, 3],
          [1, 1],
          [0, 2],
        ]),
      },
    });

    const record = await readRecord();
    expect(steppedTo()).toBe("8 to 14 Mar");
    expect(record.article.classList).toContain("bg-card");
    expect(record.article.classList).not.toContain("bg-surface-frozen");
    expect(record.headline).toEqual(["Weekly snapshot · 8 to 14 Mar", "3 of 6", "tasks done"]);
    expect(record.mark).toBe("Not yet frozen. Freezes Mon 15 Mar, 12:00");
    expect(readBars(record.article)).toMatchObject({ title: "Tasks by day", today: "Wed 10" });
    expect(record.lists).toHaveLength(3);
    expect(new Set(server.requests.map((request) => request.path))).toEqual(
      new Set([weekPathOf("2027-03-08"), "/api/settings"]),
    );
  });

  it.each([
    "/snapshots?kind=monthly",
    // Any day of the month will do.
    "/snapshots?kind=monthly&period=2027-01-31",
  ])("shows the current month so far at %s", async (path) => {
    const { server } = renderApp({
      path,
      now: new Date(2027, 0, 14, 9, 0),
      answers: { [monthPathOf("2027-01-01")]: month("2027-01-01", false, januaryLists) },
    });

    const record = await readRecord();
    expect(titles()).toEqual(["Snapshots"]);
    expect(pickedTabs()).toEqual(["Monthly"]);
    expect(steppedTo()).toBe("January 2027");
    expect(record.article.classList).toContain("bg-card");
    expect(record.article.classList).not.toContain("bg-surface-frozen");
    expect(record.headline).toEqual([
      "Monthly snapshot · January 2027",
      "3 of 6",
      "deliverables due this month are delivered",
    ]);
    expect(record.mark).toBe("Not yet frozen. Freezes Mon 1 Feb, 12:00");
    expect(record.lists).toEqual([
      {
        title: "Due this month",
        rows: [
          ["Build a 10 km base", "Due 3 Jan · Finished 2 Jan"],
          ["Chapter 2 draft", "Due 9 Jan · Finished 9 Jan"],
          ["Buy race shoes", "Due 10 Jan · Finished 8 Jan"],
          ["Finish lessons 1 to 20", "Due 10 Jan · Not finished"],
          // Due today, so there is still time.
          ["Clear the spare room", "Due 14 Jan"],
          ["Chapter 3 draft", "Due 19 Jan"],
        ],
      },
      {
        title: "Moved due dates",
        rows: [
          ["Complete a 10-mile run", "7 Feb to 14 Feb +7 days"],
          ["Chapter 3 draft", "12 Jan to 19 Jan +7 days"],
          ["Clear the spare room", "31 Jan to 14 Jan −17 days"],
        ],
      },
    ]);
    expect(readGoals(record.article)).toEqual(januaryGoals);
    expect(screen.getByText("Off pace").classList).toContain("text-state-off-track");
    expect(new Set(server.requests.map((request) => request.path))).toEqual(
      new Set([monthPathOf("2027-01-01"), "/api/settings"]),
    );
  });

  it("shows a frozen month with the same parts, and nothing to press", async () => {
    const { server } = renderApp({
      path: "/snapshots?kind=monthly&period=2027-01-20",
      answers: {
        [monthPathOf("2027-01-01")]: month("2027-01-01", true, januaryLists),
        "/api/settings": [],
      },
    });

    const record = await readRecord();
    expect(steppedTo()).toBe("January 2027");
    expect(record.article.classList).toContain("bg-surface-frozen");
    expect(record.headline).toEqual([
      "Monthly snapshot · January 2027",
      "3 of 6",
      "deliverables due this month are delivered",
    ]);
    expect(record.mark).toBe("Frozen Mon 1 Feb, 12:00");
    expect(record.lists.map(({ title, rows }) => [title, rows.length])).toEqual([
      ["Due this month", 6],
      ["Moved due dates", 3],
    ]);
    expect(record.lists[0]?.rows.at(-1)).toEqual(["Chapter 3 draft", "Due 19 Jan · Not finished"]);
    expect(readGoals(record.article)).toEqual(januaryGoals);
    // Only the table, which scrolls by keyboard.
    expect([...record.article.querySelectorAll(CONTROLS)]).toEqual([
      screen.getByRole("region", { name: "Goals and how they stand" }),
    ]);
    expect(server.requests.map((request) => request.path)).toEqual([
      monthPathOf("2027-01-01"),
      "/api/settings",
    ]);
  });

  it("shows a dash and three sentences for a month with nothing in it", async () => {
    renderApp({
      path: "/snapshots?kind=monthly&period=2026-12-01",
      answers: { [monthPathOf("2026-12-01")]: month("2026-12-01", true) },
    });

    const { article, headline, lists } = await readRecord();
    expect(headline[1]).toBe("–");
    expect(lists).toEqual([
      { title: "Due this month", rows: [], empty: "– No deliverables due" },
      { title: "Moved due dates", rows: [], empty: "– No due dates moved" },
    ]);
    expect(readGoals(article)).toEqual({ title: "Goals", rows: [] });
    expect(screen.getByText("– No goals")).toBeTruthy();
  });

  it("shows a frozen quarter as the API gives it, asked for by its first day, with nothing to press", async () => {
    const { server } = renderApp({
      path: "/snapshots?kind=quarterly&period=2026-11-18",
      answers: {
        [quarterPathOf("2026-10-01")]: quarter("2026-10-01", true, { goals: autumnGoals }),
      },
    });

    const record = await readRecord();
    expect(titles()).toEqual(["Snapshots"]);
    expect(pickedTabs()).toEqual(["Quarterly"]);
    expect(steppedTo()).toBe("Oct to Dec 2026");
    expect(record.article.classList).toContain("bg-surface-frozen");
    expect(record.headline).toEqual([
      "Quarterly snapshot · October to December 2026",
      "1 of 5",
      "goals achieved",
    ]);
    expect(record.mark).toBe("Frozen Fri 1 Jan, 12:00");
    expect(record.figures).toEqual([
      ["1", "Achieved"],
      ["–", "Missed"],
      ["1", "Dropped"],
      ["1", "Target date changed"],
      ["3", "Still active"],
    ]);
    expect(readGoals(record.article)).toEqual({
      title: "Goals",
      rows: [
        ["Goal", "At the start", "At the end", "Outcome", "Changes"],
        ["Read 12 books in 2026", "9/12", "12/12", "Achieved 28 Dec 2026", "–"],
        ["Run a half marathon", "0/5", "1/5", "Active", "Target date 14 Mar to 28 Mar +14 days"],
        ["Finish the first draft of the book", "1/7", "2/7", "Active", "–"],
        ["Pass the Spanish B1 exam", "0/5", "1/5", "Active", "–"],
        ["Learn to sail", "0/3", "0/3", "Dropped 15 Nov 2026", "–"],
      ],
    });
    expect(record.lists).toEqual([
      {
        title: "Active going into quarter 1, 2027",
        rows: [
          ["Run a half marathon", "by 28 Mar"],
          ["Finish the first draft of the book", "by 30 Apr"],
          ["Pass the Spanish B1 exam", "by 12 Jun"],
        ],
      },
    ]);
    // Only the table, which scrolls by keyboard.
    expect([...record.article.querySelectorAll(CONTROLS)]).toEqual([
      screen.getByRole("region", { name: "Goals and what became of them" }),
    ]);
    expect(server.requests.map((request) => request.path)).toEqual([
      quarterPathOf("2026-10-01"),
      "/api/settings",
    ]);
  });

  it.each([
    "/snapshots?kind=quarterly",
    // Any day of the quarter will do.
    "/snapshots?kind=quarterly&period=2027-03-31",
  ])("shows the current quarter so far at %s", async (path) => {
    const { server } = renderApp({
      path,
      answers: { [quarterPathOf("2027-01-01")]: quarter("2027-01-01", false, winter) },
    });

    const record = await readRecord();
    expect(steppedTo()).toBe("Jan to Mar 2027");
    expect(record.article.classList).toContain("bg-card");
    expect(record.article.classList).not.toContain("bg-surface-frozen");
    expect(record.headline).toEqual([
      "Quarterly snapshot · January to March 2027",
      "2 of 3",
      "goals achieved",
    ]);
    expect(record.mark).toBe("Not yet frozen. Freezes Thu 1 Apr, 12:00");
    expect(record.figures).toEqual([
      ["2", "Achieved"],
      ["1", "Missed"],
      ["3", "Dropped"],
      ["4", "Target date changed"],
      ["5", "Still active"],
    ]);
    expect(readGoals(record.article).rows.slice(1)).toEqual([
      ["Renew the passport", "–", "–", "Missed 20 Feb", "–"],
      ["Run a half marathon", "1/5", "3/5", "Active", "Target date 4 Apr to 28 Mar −7 days"],
      ["Plant the garden", "0/2", "2/2", "Achieved 2 Mar", "–"],
    ]);
    expect(record.lists).toEqual([
      {
        title: "Active going into quarter 2, 2027",
        rows: [["Run a half marathon", "by 28 Mar"]],
      },
    ]);
    expect(new Set(server.requests.map((request) => request.path))).toEqual(
      new Set([quarterPathOf("2027-01-01"), "/api/settings"]),
    );
  });

  it("shows dashes and two sentences for a quarter with no goals", async () => {
    renderApp({
      path: "/snapshots?kind=quarterly&period=2026-10-01",
      answers: { [quarterPathOf("2026-10-01")]: quarter("2026-10-01", true) },
    });

    const { article, headline, figures, lists } = await readRecord();
    expect(headline[1]).toBe("–");
    expect(figures.map(([value]) => value)).toEqual(["–", "–", "–", "–", "–"]);
    expect(readGoals(article)).toEqual({ title: "Goals", rows: [] });
    expect(screen.getByText("– No goals")).toBeTruthy();
    expect(lists).toEqual([
      {
        title: "Active going into quarter 1, 2027",
        rows: [],
        empty: "– No goals still active",
      },
    ]);
  });

  it.each([
    {
      name: "week",
      kind: "weekly",
      eyebrow: "Weekly snapshot",
      start: "2027-01-06",
      answers: {
        [weekPathOf("2027-01-04")]: januaryWeek,
        [weekPathOf("2026-12-21")]: week("2026-12-21", true),
      },
      last: { period: "2027-01-04", shown: "4 to 10 Jan" },
      between: { period: "2026-12-28", shown: "28 Dec 2026 to 3 Jan" },
      first: { period: "2026-12-21", shown: "21 to 27 Dec 2026" },
    },
    {
      name: "month",
      kind: "monthly",
      eyebrow: "Monthly snapshot",
      start: "2027-01-20",
      answers: {
        [monthPathOf("2027-01-01")]: month("2027-01-01", true),
        [monthPathOf("2026-11-01")]: month("2026-11-01", true),
      },
      last: { period: "2027-01-01", shown: "January 2027" },
      between: { period: "2026-12-01", shown: "December 2026" },
      first: { period: "2026-11-01", shown: "November 2026" },
    },
    {
      name: "quarter",
      kind: "quarterly",
      eyebrow: "Quarterly snapshot",
      start: "2027-02-14",
      answers: {
        [quarterPathOf("2027-01-01")]: quarter("2027-01-01", false),
        [quarterPathOf("2026-07-01")]: quarter("2026-07-01", true),
      },
      last: { period: "2027-01-01", shown: "Jan to Mar 2027", named: "January to March 2027" },
      between: { period: "2026-10-01", shown: "Oct to Dec 2026" },
      first: { period: "2026-07-01", shown: "Jul to Sep 2026", named: "July to September 2026" },
    },
  ])("steps a $name at a time, over one with no snapshot, kept in the address", async (row) => {
    const { name, kind, eyebrow, start, answers, last, between, first } = row;
    const { router, unmount } = renderApp({
      path: `/snapshots?kind=${kind}&period=${start}`,
      answers,
    });
    const expectPeriod = async ({ period, shown }: Stop, sentence: string) => {
      await screen.findByText(sentence);
      expect(steppedTo()).toBe(shown);
      expect(router.state.location.search).toEqual({ kind, period });
    };
    const step = async (way: "before" | "after") =>
      userEvent.click(await screen.findByRole("link", { name: `Show the ${name} ${way}` }));

    await screen.findByText(`${eyebrow} · ${nameOf(last)}`);
    await step("before");
    await expectPeriod(between, `No snapshot of ${between.shown}.`);
    await step("before");
    await expectPeriod(first, `${eyebrow} · ${nameOf(first)}`);
    const { href } = router.state.location;
    await step("after");
    await expectPeriod(between, `No snapshot of ${between.shown}.`);
    await step("after");
    await expectPeriod(last, `${eyebrow} · ${nameOf(last)}`);

    unmount();
    renderApp({ path: href, answers });
    await screen.findByText(`${eyebrow} · ${nameOf(first)}`);
    expect(steppedTo()).toBe(first.shown);
  });

  it("steps a day at a time, over a day with no snapshot, and keeps the day in the address", async () => {
    const answers = {
      [pathOf("2027-01-12")]: snapshot("2027-01-12", true, january),
      [pathOf("2027-01-10")]: snapshot("2027-01-10", true),
    };
    const { router, unmount } = renderApp({ path: "/snapshots?period=2027-01-12", answers });
    const expectDay = async (period: Day, name: string, sentence: string) => {
      await screen.findByText(sentence);
      expect(steppedTo()).toBe(name);
      expect(router.state.location.search).toMatchObject({ period });
    };
    const step = async (label: string) =>
      userEvent.click(await screen.findByRole("link", { name: label }));

    await expectDay("2027-01-12", "Tue 12 Jan", "Daily snapshot · Tue 12 Jan");
    await step(BEFORE);
    await expectDay("2027-01-11", "Mon 11 Jan", "No snapshot of Mon 11 Jan.");
    await step(BEFORE);
    await expectDay("2027-01-10", "Sun 10 Jan", "Daily snapshot · Sun 10 Jan");
    const { href } = router.state.location;
    await step(AFTER);
    await expectDay("2027-01-11", "Mon 11 Jan", "No snapshot of Mon 11 Jan.");
    await step(AFTER);
    await expectDay("2027-01-12", "Tue 12 Jan", "Daily snapshot · Tue 12 Jan");

    unmount();
    renderApp({ path: href, answers });
    await screen.findByText("Daily snapshot · Sun 10 Jan");
    expect(steppedTo()).toBe("Sun 10 Jan");
  });

  it("steps back from the current day when the address names no day", async () => {
    const { router } = renderApp({ path: "/snapshots" });

    await userEvent.click(await screen.findByRole("link", { name: BEFORE }));

    await screen.findByText("No snapshot of Tue 9 Mar.");
    expect(router.state.location.search).toMatchObject({ period: "2027-03-09" });
  });

  it.each([
    { from: "the current day", search: "", label: AFTER, canStep: false },
    { from: "the current day by name", search: "period=2027-03-10", label: AFTER, canStep: false },
    { from: "a later day", search: "period=2027-03-11", label: AFTER, canStep: false },
    { from: "the day before", search: "period=2027-03-09", label: AFTER, canStep: true },
    { from: "the current week", search: "kind=weekly", label: WEEK_AFTER, canStep: false },
    {
      from: "a day of the current week",
      search: "kind=weekly&period=2027-03-08",
      label: WEEK_AFTER,
      canStep: false,
    },
    {
      from: "a later week",
      search: "kind=weekly&period=2027-03-15",
      label: WEEK_AFTER,
      canStep: false,
    },
    {
      from: "the last week that can be written",
      search: "kind=weekly&period=9999-12-26",
      label: WEEK_AFTER,
      canStep: false,
    },
    {
      from: "the week before",
      search: "kind=weekly&period=2027-03-07",
      label: WEEK_AFTER,
      canStep: true,
    },
    { from: "the first day", search: "period=0001-01-01", label: BEFORE, canStep: false },
    { from: "the second day", search: "period=0001-01-02", label: BEFORE, canStep: true },
    {
      from: "the first week",
      search: "kind=weekly&period=0001-01-07",
      label: WEEK_BEFORE,
      canStep: false,
    },
    {
      from: "the second week",
      search: "kind=weekly&period=0001-01-08",
      label: WEEK_BEFORE,
      canStep: true,
    },
    { from: "the current month", search: "kind=monthly", label: MONTH_AFTER, canStep: false },
    {
      from: "a later month",
      search: "kind=monthly&period=2027-04-01",
      label: MONTH_AFTER,
      canStep: false,
    },
    {
      from: "the month before",
      search: "kind=monthly&period=2027-02-28",
      label: MONTH_AFTER,
      canStep: true,
    },
    {
      from: "the first month",
      search: "kind=monthly&period=0001-01-31",
      label: MONTH_BEFORE,
      canStep: false,
    },
    {
      from: "the second month",
      search: "kind=monthly&period=0001-02-01",
      label: MONTH_BEFORE,
      canStep: true,
    },
    { from: "the current quarter", search: "kind=quarterly", label: QUARTER_AFTER, canStep: false },
    {
      from: "a later quarter",
      search: "kind=quarterly&period=2027-04-01",
      label: QUARTER_AFTER,
      canStep: false,
    },
    {
      from: "the quarter before",
      search: "kind=quarterly&period=2026-12-31",
      label: QUARTER_AFTER,
      canStep: true,
    },
    {
      from: "the first quarter",
      search: "kind=quarterly&period=0001-03-31",
      label: QUARTER_BEFORE,
      canStep: false,
    },
    {
      from: "the second quarter",
      search: "kind=quarterly&period=0001-04-01",
      label: QUARTER_BEFORE,
      canStep: true,
    },
  ])("has a link to “$label” from $from: $canStep", async ({ search, label, canStep }) => {
    renderApp({ path: `/snapshots?${search}` });
    await screen.findByText(/^No snapshot of/);

    expect(screen.queryAllByRole("link", { name: label })).toHaveLength(canStep ? 1 : 0);
    const buttons = screen.queryAllByRole<HTMLButtonElement>("button", { name: label });
    expect(buttons.map((button) => button.disabled)).toEqual(canStep ? [] : [true]);
  });

  it("stops at the current day, and lets John step on within a minute of midnight", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 2, 10, 23, 59);
    renderApp({ path: "/snapshots?period=2027-03-09", now: () => clock });
    await userEvent.click(await screen.findByRole("link", { name: AFTER }));
    await screen.findByText("No snapshot of Wed 10 Mar.");
    expect(screen.getByRole<HTMLButtonElement>("button", { name: AFTER }).disabled).toBe(true);

    clock = new Date(2027, 2, 11, 0, 0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await screen.findByRole("link", { name: AFTER });
    expect(steppedTo()).toBe("Wed 10 Mar");
  });

  it.each(kinds)("keeps $kind in the address, and the day for the way back", async (row) => {
    const { kind, tab, sentence } = row;
    const answers = { [pathOf("2027-01-12")]: snapshot("2027-01-12", true, january) };
    const first = renderApp({ path: "/snapshots?period=2027-01-12", answers });
    await screen.findByRole("article");

    await userEvent.click(screen.getByRole("button", { name: tab }));

    await screen.findByText(sentence);
    expect(pickedTabs()).toEqual([tab]);
    expect(first.router.state.location.search).toEqual({ kind, period: "2027-01-12" });

    first.unmount();
    const { router } = renderApp({ path: first.router.state.location.href, answers });
    await screen.findByText(sentence);
    expect(pickedTabs()).toEqual([tab]);

    await userEvent.click(screen.getByRole("button", { name: "Daily" }));

    await screen.findByText("Daily snapshot · Tue 12 Jan");
    expect(pickedTabs()).toEqual(["Daily"]);
    expect(router.state.location.search).toEqual({ kind: "daily", period: "2027-01-12" });
  });

  it("moves on to the new day within a minute of midnight", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 2, 10, 23, 59);
    renderApp({
      path: "/snapshots",
      now: () => clock,
      answers: {
        [pathOf("2027-03-10")]: snapshot("2027-03-10", false, march),
        [pathOf("2027-03-11")]: snapshot("2027-03-11", false),
      },
    });
    expect((await readRecord()).headline[0]).toBe("Daily snapshot · Wed 10 Mar");

    clock = new Date(2027, 2, 11, 0, 0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await screen.findByText("Daily snapshot · Thu 11 Mar");
    expect((await readRecord()).mark).toBe("Not yet frozen. Freezes Fri 12 Mar, 12:00");
  });

  it.each([
    {
      name: "a day",
      search: "period=2027-03-09",
      path: pathOf("2027-03-09"),
      answer: (isFrozen: boolean) => snapshot("2027-03-09", isFrozen),
      noon: new Date(2027, 2, 10, 12, 0),
      freezes: "Wed 10 Mar, 12:00",
    },
    {
      name: "last week",
      search: "kind=weekly&period=2027-03-01",
      path: weekPathOf("2027-03-01"),
      answer: (isFrozen: boolean) => week("2027-03-01", isFrozen),
      noon: new Date(2027, 2, 8, 12, 0),
      freezes: "Mon 8 Mar, 12:00",
    },
  ])("shows $name as frozen within a minute of noon, when it is left open", async (row) => {
    const { search, path, answer, noon, freezes } = row;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(noon.getTime() - 60_000);
    renderApp({
      path: `/snapshots?${search}`,
      now: () => clock,
      answers: { [path]: () => answer(clock >= noon) },
    });
    expect((await readRecord()).mark).toBe(`Not yet frozen. Freezes ${freezes}`);

    clock = noon;
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await screen.findByText(`Frozen ${freezes}`);
    expect((await readRecord()).article.classList).toContain("bg-surface-frozen");
  });

  it.each([
    {
      name: "day",
      address: "/snapshots",
      now: new Date(2027, 2, 10, 0, 0),
      path: pathOf("2027-03-10"),
      answer: snapshot("2027-03-10", false, march),
      sentence: "No snapshot of Wed 10 Mar.",
      eyebrow: "Daily snapshot · Wed 10 Mar",
    },
    {
      name: "week",
      address: "/snapshots?kind=weekly",
      now: new Date(2027, 2, 8, 0, 0),
      path: weekPathOf("2027-03-08"),
      answer: week("2027-03-08", false),
      sentence: "No snapshot of 8 to 14 Mar.",
      eyebrow: "Weekly snapshot · 8 to 14 Mar",
    },
  ])("asks again for a current $name that the server's clock hadn't reached yet", async (row) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = renderApp({ path: row.address, now: () => new Date(row.now) });
    await screen.findByText(row.sentence);

    server.answers[row.path] = row.answer;
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await screen.findByText(row.eyebrow);
  });

  it.each([
    { server: "moves on with it", minutesBehind: 0 },
    { server: "is a moment behind", minutesBehind: 1 },
  ])("shows the open week's new numbers after midnight when the server $server", async (row) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 2, 10, 23, 59);
    const path = weekPathOf("2027-03-08");
    const { server } = renderApp({
      path: "/snapshots?kind=weekly",
      now: () => clock,
      answers: { [path]: week("2027-03-08", false, [[1, 2]]) },
    });
    const headline = async () => (await readRecord()).headline[1];
    expect(await headline()).toBe("1 of 2");
    const passMinute = async () => {
      clock = new Date(clock.getTime() + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    };

    for (let minute = 0; minute < row.minutesBehind; minute++) {
      await passMinute();
      expect(await headline()).toBe("1 of 2");
    }
    // The open tasks of the day before are carried over, and count on the new one too.
    server.answers[path] = week("2027-03-08", false, [
      [1, 2],
      [0, 0],
      [0, 0],
      [0, 1],
    ]);
    await passMinute();

    await screen.findByText("1 of 3");
    expect(readBars((await readRecord()).article).today).toBe("Thu 11");
  });

  it("doesn't ask again for a frozen week that is left open over midnight", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 2, 10, 23, 59);
    const { server } = renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-04",
      now: () => clock,
      answers: { [weekPathOf("2027-01-04")]: januaryWeek, "/api/settings": [] },
    });
    await screen.findByRole("article");

    for (let minute = 0; minute < 3; minute++) {
      clock = new Date(clock.getTime() + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    }

    expect(server.requests.map(({ path }) => path)).toEqual([
      weekPathOf("2027-01-04"),
      "/api/settings",
    ]);
  });

  it.each([
    { search: "period=2027-01-04", sentence: "No snapshot of Mon 4 Jan." },
    { search: "kind=weekly&period=2027-01-04", sentence: "No snapshot of 4 to 10 Jan." },
  ])("says “$sentence” when the API has none", async ({ search, sentence }) => {
    renderApp({ path: `/snapshots?${search}` });

    const shown = await screen.findByText(sentence);
    expect(titles()).toEqual(["Snapshots"]);
    const cards = document.querySelectorAll('[data-slot="card"]');
    expect(texts(cards)).toEqual([sentence]);
    expect(cards[0]?.contains(shown)).toBe(true);
    expect(screen.queryByRole("article")).toBeNull();
  });

  it("shows the error screen for any other failure", async () => {
    renderApp({
      path: "/snapshots?period=2027-01-04",
      answers: { [pathOf("2027-01-04")]: 500 },
    });

    await screen.findByRole("heading", { level: 1, name: "Something went wrong" });
    expect(screen.queryByText(/^No snapshot of/)).toBeNull();
  });

  const answerOf = { daily: snapshot, weekly: week, monthly: month, quarterly: quarter };
  it.each<{
    kind: keyof typeof answerOf;
    day: Day;
    isFrozen: boolean;
    seconds: number;
    requests: number;
  }>([
    { kind: "daily", day: "2027-01-12", isFrozen: true, seconds: 11, requests: 1 },
    { kind: "daily", day: "2027-01-12", isFrozen: true, seconds: 240, requests: 1 },
    { kind: "daily", day: "2027-03-10", isFrozen: false, seconds: 5, requests: 1 },
    { kind: "daily", day: "2027-03-10", isFrozen: false, seconds: 11, requests: 2 },
    // Longer than the cache keeps an answer that no screen shows, unless it is told to.
    { kind: "weekly", day: "2027-01-04", isFrozen: true, seconds: 360, requests: 1 },
    { kind: "weekly", day: "2027-03-08", isFrozen: false, seconds: 11, requests: 2 },
    { kind: "monthly", day: "2027-01-01", isFrozen: true, seconds: 360, requests: 1 },
    { kind: "quarterly", day: "2026-10-01", isFrozen: true, seconds: 360, requests: 1 },
  ])("asks $requests time(s) for $kind $day opened twice, $seconds seconds apart", async (row) => {
    const { kind, day, isFrozen, seconds, requests } = row;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const path = `/api/snapshots/${kind}/${day}`;
    const { router, server } = renderApp({
      path: `/snapshots?kind=${kind}&period=${day}`,
      answers: { [path]: answerOf[kind](day, isFrozen) },
    });
    const asked = () =>
      server.requests.filter((request: StubRequest) => request.path === path).length;
    await screen.findByRole("article");
    expect(asked()).toBe(1);

    await act(() => router.navigate({ to: "/yesterday" }));
    await waitFor(() => expect(screen.queryByRole("article")).toBeNull());
    await act(() => vi.advanceTimersByTimeAsync(seconds * 1000));
    await act(async () => router.history.back());
    await screen.findByRole("article");
    // Long enough for a request that the screen starts once it shows.
    await act(() => vi.advanceTimersByTimeAsync(100));

    expect(asked()).toBe(requests);
  });
});

type Rating = WeeklySnapshotWork["ratings"][number];

type Worked = {
  /** The minutes worked from Monday on, with none on the days after them. */
  minutes: number[];
  target?: number | null;
  ratings?: Rating[];
};

/** The days of a period with these minutes worked from its first day on, and their sum. */
function workedDays(period: Period, minutes: number[]) {
  const days = daysIn(period).map((day, index) => ({
    day,
    workedMs: (minutes[index] ?? 0) * 60_000,
  }));
  return { days, workedMs: days.reduce((sum, day) => sum + day.workedMs, 0) };
}

/** A week with no tasks and this work. */
function workedWeek(
  monday: Day,
  isFrozen: boolean,
  { minutes, target = null, ratings = [] }: Worked,
): WeeklySnapshot {
  const worked = workedDays(periodOf("weekly", monday), minutes);
  return week(monday, isFrozen, [], {}, { ...worked, hoursTarget: target, ratings });
}

/**
 * A month with no deliverables or goals. It has these minutes worked from its 1st on, and
 * these targets for the weeks that have a day in it, with none for those after them.
 */
function workedMonth(
  first: Day,
  isFrozen: boolean,
  minutes: number[],
  targets: (number | null)[] = [],
): MonthlySnapshot {
  const worked = workedDays(periodOf("monthly", first), minutes);
  const mondays = new Set(worked.days.map(({ day }) => periodOf("weekly", day).firstDay));
  const hoursTargets = [...mondays].map((firstDay, index) => ({
    firstDay,
    hoursPerWeek: targets[index] ?? null,
  }));
  const ratings = [
    {
      level: 5,
      ratedAt: momentAt(first, "17:00").toISOString(),
      adding: [{ id: 1, name: "Sleep" }],
      relieving: [{ id: 2, name: "Training" }],
    },
  ];
  return month(first, isFrozen, {}, { ...worked, hoursTargets, ratings });
}

/**
 * The section of the record on the page with this heading. The sections after it must be
 * those headed `after`, so with none it is the last one.
 */
async function findSection(name: string, after: string[] = []): Promise<HTMLElement> {
  const article = await screen.findByRole("article");
  const section = within(article)
    .getByRole("heading", { level: 2, name })
    .closest<HTMLElement>('[data-slot="frozen-record-section"]');
  if (!section) {
    throw new Error("no section around the heading");
  }
  const sections = [...article.children];
  const following = sections.slice(sections.indexOf(section) + 1);
  expect(following.map((each) => each.querySelector("h2")?.textContent)).toEqual(after);
  return section;
}

const findWork = (after?: string[]) => findSection("Work", after);

const markedDays = (section: HTMLElement) =>
  [...section.querySelectorAll('[data-slot="day-bars-today"]')].map(
    (mark) => mark.closest('[data-slot="day-bars-day"]')?.textContent,
  );

/** What the small bars of a week say, from the text under each, Monday first. */
const barsText = (days: string[]) =>
  ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
    .map((weekday, index) => `${days[index]}${weekday}`)
    .join("");

const dashes = ["–", "–", "–", "–", "–", "–", "–"];

const WORK = { id: 1, name: "Work" };
const TRAINING = { id: 2, name: "Training" };
const SLEEP = { id: 3, name: "Sleep" };

type CheckIn = Partial<Pick<Rating, "adding" | "relieving">> & Pick<Rating, "level">;

/** Check-ins of the week from this Monday, an hour apart. A side that is left out names none. */
const checkInsOf = (monday: Day, checkIns: CheckIn[]): Rating[] =>
  checkIns.map((checkIn, index) => ({
    adding: [],
    relieving: [],
    ...checkIn,
    ratedAt: new Date(momentAt(monday, "09:00").getTime() + index * 3_600_000).toISOString(),
  }));

describe("the Work and Stress sections of a weekly or a monthly snapshot", () => {
  const weekLists = ["Deliverables finished", "Moved forward", "Slipped"];

  it.each([
    { kind: "weekly", path: weekPathOf("2027-01-04"), saved: januaryWeek, last: weekLists },
    {
      kind: "monthly",
      path: monthPathOf("2027-01-01"),
      saved: month("2027-01-01", true, januaryLists),
      last: ["Goals"],
    },
  ])("aren't there for a $kind one that was saved with no work part", async (row) => {
    renderApp({
      path: `/snapshots?kind=${row.kind}&period=2027-01-04`,
      answers: { [row.path]: row.saved, "/api/settings": [{ name: "show-work", value: "on" }] },
    });

    const { article } = await readRecord();
    expect(within(article).queryByRole("heading", { name: "Work" })).toBeNull();
    expect(within(article).queryByRole("heading", { name: "Stress" })).toBeNull();
    expect(texts(article.lastElementChild?.querySelectorAll("h2") ?? [])).toEqual(row.last);
  });

  it.each([
    {
      section: "Work",
      setting: "show-work",
      kind: "weekly",
      path: weekPathOf("2027-01-04"),
      saved: workedWeek("2027-01-04", true, { minutes: [450], target: 40 }),
      last: weekLists,
    },
    {
      section: "Work",
      setting: "show-work",
      kind: "monthly",
      path: monthPathOf("2027-01-01"),
      saved: workedMonth("2027-01-01", true, [450], [40, 40]),
      last: ["Goals"],
    },
    {
      section: "Stress",
      setting: "show-mentals",
      kind: "weekly",
      path: weekPathOf("2027-01-04"),
      saved: workedWeek("2027-01-04", true, {
        minutes: [450],
        ratings: checkInsOf("2027-01-04", [{ level: 3, adding: [SLEEP] }]),
      }),
      last: ["Work"],
    },
  ])("never show $section in a $kind one while it is off, or before that is known", async (row) => {
    let release = () => {};
    const settings = new Promise((resolve) => {
      release = () => resolve([{ name: row.setting, value: "off" }]);
    });
    const { server } = renderApp({
      path: `/snapshots?kind=${row.kind}&period=2027-01-04`,
      answers: { [row.path]: row.saved, "/api/settings": () => settings },
    });
    await screen.findByText("Loading…");
    await waitFor(() => expect(server.requests.map(({ path }) => path)).toContain(row.path));
    // Long enough for the snapshot's answer to show, if the screen didn't wait.
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(screen.queryByRole("article")).toBeNull();

    release();

    const { article } = await readRecord();
    expect(within(article).queryByRole("heading", { name: row.section })).toBeNull();
    expect(texts(article.lastElementChild?.querySelectorAll("h2") ?? [])).toEqual(row.last);
  });
});

describe("the Stress section of a weekly snapshot", () => {
  it.each<{
    name: string;
    isFrozen: boolean;
    checkIns: CheckIn[];
    says: string[];
  }>([
    {
      name: "a frozen week, with its contributors by their ids",
      isFrozen: true,
      checkIns: [
        { level: 3, adding: [SLEEP], relieving: [TRAINING] },
        { level: 4, adding: [WORK, SLEEP], relieving: [TRAINING] },
        { level: 2, relieving: [WORK] },
        { level: 3, adding: [WORK], relieving: [TRAINING] },
        { level: 4, adding: [WORK, SLEEP] },
        { level: 2, relieving: [TRAINING] },
        { level: 3, adding: [WORK] },
        { level: 4, adding: [WORK], relieving: [TRAINING] },
        { level: 3, adding: [WORK] },
        { level: 3 },
      ],
      says: [
        "10 check-ins",
        "levels from 2 to 4",
        "How many check-ins named each contributor",
        ...["Work", "Adding 6 · Relieving 1"],
        ...["Training", "Adding 0 · Relieving 5"],
        ...["Sleep", "Adding 3 · Relieving 0"],
      ],
    },
    {
      name: "the open week so far",
      isFrozen: false,
      checkIns: [{ level: 1 }, { level: 5, adding: [SLEEP] }],
      says: [
        "2 check-ins",
        "levels from 1 to 5",
        "How many check-ins named each contributor",
        ...["Sleep", "Adding 1 · Relieving 0"],
      ],
    },
    {
      name: "one check-in, which named no contributor",
      isFrozen: true,
      checkIns: [{ level: 3 }],
      says: ["1 check-in", "level 3"],
    },
    {
      name: "several check-ins at one level, which named no contributor",
      isFrozen: true,
      checkIns: [{ level: 3 }, { level: 3 }, { level: 3 }],
      says: ["3 check-ins", "level 3"],
    },
  ])("shows $name", async ({ isFrozen, checkIns, says }) => {
    const ratings = checkInsOf("2027-01-04", checkIns);
    renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-04",
      now: isFrozen ? new Date(2027, 0, 14, 14, 42) : new Date(2027, 0, 7, 14, 42),
      answers: {
        [weekPathOf("2027-01-04")]: workedWeek("2027-01-04", isFrozen, { minutes: [450], ratings }),
      },
    });

    const section = await findSection("Stress");
    // All of it, so that there are no other words.
    expect(textOf(section)).toBe(["Stress", ...says].join(""));
    expect(section.previousElementSibling?.querySelector("h2")?.textContent).toBe("Work");
    expect(section.querySelectorAll(CONTROLS)).toHaveLength(0);
  });

  it("isn't there for a week with work and no check-ins", async () => {
    renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-04",
      answers: { [weekPathOf("2027-01-04")]: workedWeek("2027-01-04", true, { minutes: [450] }) },
    });

    await findWork();
    expect(screen.queryByRole("heading", { name: "Stress" })).toBeNull();
  });

  it("shows while Work is off and Mentals is on", async () => {
    const ratings = checkInsOf("2027-01-04", [{ level: 3 }]);
    renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-04",
      answers: {
        [weekPathOf("2027-01-04")]: workedWeek("2027-01-04", true, { minutes: [450], ratings }),
        "/api/settings": [
          { name: "show-work", value: "off" },
          { name: "show-mentals", value: "on" },
        ],
      },
    });

    await findSection("Stress");
    expect(within(screen.getByRole("article")).queryByRole("heading", { name: "Work" })).toBeNull();
  });
});

describe("the Work section of a monthly snapshot", () => {
  /** Each week's row: all that it says, its bar if it has one, and whether it has day bars. */
  const readWeeks = (section: HTMLElement) =>
    [...section.querySelectorAll<HTMLElement>('[data-slot="amount-row"]')].map((row) => {
      const bar = within(row).queryByRole("progressbar");
      const mark = row.querySelector<HTMLElement>('[data-slot="progress-bar-target"]');
      return {
        text: textOf(row),
        bar: bar && [
          bar.getAttribute("aria-label"),
          bar.getAttribute("aria-valuetext"),
          mark?.style.left,
        ],
        hasDayBars: row.querySelector('[data-slot="day-bars"]') !== null,
      };
    });

  it.each([
    {
      name: "with targets that changed and one that was cleared",
      first: "2027-01-01",
      minutes: [
        ...[375, 0, 0],
        ...[720, 720, 718, 312, 0, 0, 0],
        ...[450, 450, 450, 450, 0, 0, 0],
        ...[450, 450, 450, 0, 0, 0, 0],
      ],
      targets: [45, 40, 36, null, null],
      total: "99h 55m",
      weeks: [
        { text: "1 to 3 Jan6h 15m", bar: null, hasDayBars: false },
        {
          text: `4 to 10 Jan41h 10m of 40h${barsText(["12h 00", "12h 00", "11h 58", "5h 12", "–", "–", "–"])}`,
          bar: ["Hours worked, 4 to 10 Jan", "41h 10m of 40h", "80%"],
          hasDayBars: true,
        },
        {
          text: `11 to 17 Jan30h 00m of 36h${barsText(["7h 30", "7h 30", "7h 30", "7h 30", "–", "–", "–"])}`,
          bar: ["Hours worked, 11 to 17 Jan", "30h 00m of 36h", "90%"],
          hasDayBars: true,
        },
        {
          text: `18 to 24 Jan22h 30m${barsText(["7h 30", "7h 30", "7h 30", "–", "–", "–", "–"])}`,
          bar: null,
          hasDayBars: true,
        },
        { text: `25 to 31 Jan–${barsText(dashes)}`, bar: null, hasDayBars: true },
      ],
    },
    {
      name: "with nothing worked and no target, cut at both ends",
      first: "2026-12-01",
      minutes: [],
      targets: [],
      total: "–",
      weeks: [
        { text: "1 to 6 Dec 2026–", bar: null, hasDayBars: false },
        { text: `7 to 13 Dec 2026–${barsText(dashes)}`, bar: null, hasDayBars: true },
        { text: `14 to 20 Dec 2026–${barsText(dashes)}`, bar: null, hasDayBars: true },
        { text: `21 to 27 Dec 2026–${barsText(dashes)}`, bar: null, hasDayBars: true },
        { text: "28 to 31 Dec 2026–", bar: null, hasDayBars: false },
      ],
    },
  ])("shows the hours of a frozen month $name", async (row) => {
    renderApp({
      path: `/snapshots?kind=monthly&period=${row.first}`,
      answers: {
        [monthPathOf(row.first)]: workedMonth(row.first, true, row.minutes, row.targets),
      },
    });

    const section = await findWork();
    expect(readWeeks(section)).toEqual(row.weeks);
    // All of it, so that there are no other words, such as of the stress ratings.
    const weeks = row.weeks.map(({ text }) => text).join("");
    expect(textOf(section)).toBe(`Work${row.total}worked this month${weeks}`);
    expect(markedDays(section)).toEqual([]);
    expect(section.querySelectorAll(CONTROLS)).toHaveLength(0);
  });

  it("shows the open month so far, with today marked and no week that hasn't begun", async () => {
    const minutes = [375, 0, 0, 480, 480, 480, 480, 480, 0, 0, 450, 450, 450, 180];
    renderApp({
      path: "/snapshots?kind=monthly",
      now: new Date(2027, 0, 14, 14, 42),
      answers: {
        [monthPathOf("2027-01-01")]: workedMonth(
          "2027-01-01",
          false,
          minutes,
          [40, 40, 40, 40, 40],
        ),
      },
    });

    const section = await findWork();
    expect(textOf(section)).toContain("Work71h 45mworked this month");
    const bars = [
      barsText(["8h 00", "8h 00", "8h 00", "8h 00", "8h 00", "–", "–"]),
      barsText(["7h 30", "7h 30", "7h 30", "3h 00", "–", "–", "–"]),
    ];
    expect(readWeeks(section).map(({ text }) => text)).toEqual([
      "1 to 3 Jan6h 15m",
      `4 to 10 Jan40h 00m of 40h${bars[0]}`,
      `11 to 17 Jan25h 30m of 40h${bars[1]}`,
    ]);
    expect(markedDays(section)).toEqual(["3h 00Thu"]);
  });
});

describe("the Work section of a weekly snapshot", () => {
  /** Opens the frozen week of 4 Jan with this work, and gives its Work section. */
  async function openFrozen(worked: Worked) {
    const view = renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-04",
      answers: { [weekPathOf("2027-01-04")]: workedWeek("2027-01-04", true, worked) },
    });
    return { ...view, section: await findWork(worked.ratings ? ["Stress"] : []) };
  }

  /** What these attributes of a part, and of all in it, hold. */
  const attributesOf = (part: HTMLElement, ...names: string[]) =>
    [part, ...part.querySelectorAll("*")].map((each) =>
      names.map((name) => each.getAttribute(name)),
    );

  const AGAINST = "worked against the weekly target";
  const ALONE = "worked this week";

  it.each([
    {
      name: "under its target",
      minutes: [450, 450, 450],
      target: 40,
      value: "22h 30m of 40h",
      label: AGAINST,
      days: ["7h 30", "7h 30", "7h 30", "–", "–", "–", "–"],
    },
    {
      name: "over its target",
      minutes: [720, 720, 718, 312],
      target: 40,
      value: "41h 10m of 40h",
      label: AGAINST,
      days: ["12h 00", "12h 00", "11h 58", "5h 12", "–", "–", "–"],
    },
    {
      name: "with a target and nothing worked",
      minutes: [],
      target: 40,
      value: "0h 00m of 40h",
      label: AGAINST,
      days: dashes,
    },
    {
      name: "with no target",
      minutes: [450, 450, 450],
      target: null,
      value: "22h 30m",
      label: ALONE,
      days: ["7h 30", "7h 30", "7h 30", "–", "–", "–", "–"],
    },
    {
      name: "with no target and nothing worked",
      minutes: [],
      target: null,
      value: "–",
      label: ALONE,
      days: dashes,
    },
  ])("shows the hours of a frozen week $name", async (row) => {
    const { section } = await openFrozen(row);

    // All of it, so that there are no other words.
    expect(textOf(section)).toBe(`Work${row.value}${row.label}${barsText(row.days)}`);
    const progress = within(section).queryByRole("progressbar");
    expect(progress?.getAttribute("aria-label")).toBe(
      row.target ? "Hours worked, 4 to 10 Jan" : undefined,
    );
    expect(progress?.getAttribute("aria-valuetext")).toBe(row.target ? row.value : undefined);
    const marks = section.querySelectorAll<HTMLElement>('[data-slot="progress-bar-target"]');
    expect([...marks].map(({ style }) => style.left)).toEqual(row.target ? ["80%"] : []);
    expect(markedDays(section)).toEqual([]);
    expect(screen.getByRole("article").querySelectorAll(CONTROLS)).toHaveLength(0);
  });

  it("has nothing of the stress ratings", async () => {
    const worked = { minutes: [450, 450, 450], target: 40 };
    const ratings = [
      { level: 2, ratedAt: new Date(2027, 0, 4, 17, 0).toISOString(), adding: [], relieving: [] },
      {
        level: 5,
        ratedAt: new Date(2027, 0, 6, 17, 0).toISOString(),
        adding: [{ id: 1, name: "Sleep" }],
        relieving: [{ id: 2, name: "Training" }],
      },
    ];
    const shown = [];
    for (const week of [worked, { ...worked, ratings }]) {
      const { section, unmount } = await openFrozen(week);
      shown.push({
        text: textOf(section),
        attributes: attributesOf(section, "class", "aria-label", "aria-valuetext"),
      });
      unmount();
    }
    expect(shown[1]).toEqual(shown[0]);
  });

  it("looks the same under the target and over it", async () => {
    const looks = [];
    for (const minutes of [
      [420, 420, 420, 300],
      [720, 720, 718, 312],
    ]) {
      const { section, unmount } = await openFrozen({ minutes, target: 40 });
      looks.push(attributesOf(section, "class"));
      unmount();
    }
    expect(looks[1]).toEqual(looks[0]);
  });

  it("shows when the settings can't be read", async () => {
    renderApp({
      path: "/snapshots?kind=weekly&period=2027-01-04",
      answers: {
        [weekPathOf("2027-01-04")]: workedWeek("2027-01-04", true, { minutes: [450], target: 40 }),
        "/api/settings": 500,
      },
    });

    expect(textOf(await findWork())).toContain("7h 30m of 40h");
  });

  const SESSIONS = "/api/work-sessions";
  const TARGET = "/api/hours-target";
  /** A time on Wed 10 Mar. */
  const at = (hours: number, minutes: number) => new Date(2027, 2, 10, hours, minutes);
  const session = (id: number, start: Date, end?: Date): WorkSession => ({
    id,
    startedAt: start.toISOString(),
    endedAt: end?.toISOString() ?? null,
  });
  const morning = session(1, at(8, 0), at(11, 0));

  type User = ReturnType<typeof userEvent.setup>;
  const press = async (user: User, name: string) =>
    user.click(await screen.findByRole("button", { name }));
  const type = async (user: User, label: string, text: string) => {
    const field = await screen.findByLabelText(label);
    await user.clear(field);
    await user.type(field, text);
  };
  const pick = async (user: User, item: string) => {
    await press(user, "Open the menu for the session 08:00 to 11:00");
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };

  it.each<{
    name: string;
    to: "/work" | "/settings";
    before: WorkSession[];
    write: string;
    answer: unknown;
    make: (user: User) => Promise<void>;
    after: Worked;
    shows: string;
  }>([
    {
      name: "a clock in",
      to: "/work",
      before: [morning],
      write: `POST ${SESSIONS}/clock-in`,
      answer: session(2, at(14, 42)),
      make: (user) => press(user, "Clock in"),
      after: { minutes: [480, 480, 181], target: 40 },
      shows: "19h 01m of 40h",
    },
    {
      name: "a clock out",
      to: "/work",
      before: [session(2, at(13, 0))],
      write: `POST ${SESSIONS}/clock-out`,
      answer: session(2, at(13, 0), at(14, 42)),
      make: (user) => press(user, "Clock out"),
      after: { minutes: [480, 480, 282], target: 40 },
      shows: "20h 42m of 40h",
    },
    {
      name: "a session added",
      to: "/work",
      before: [morning],
      write: `POST ${SESSIONS}`,
      answer: session(2, at(6, 0), at(6, 30)),
      make: async (user) => {
        await press(user, "Add session");
        await type(user, "Start time", "06:00");
        await type(user, "End time", "06:30");
        await press(user, "Add session");
      },
      after: { minutes: [480, 480, 210], target: 40 },
      shows: "19h 30m of 40h",
    },
    {
      name: "a session edited",
      to: "/work",
      before: [morning],
      write: `PATCH ${SESSIONS}/1`,
      answer: session(1, at(8, 0), at(10, 0)),
      make: async (user) => {
        await pick(user, "Edit session");
        await type(user, "End time", "10:00");
        await press(user, "Save session");
      },
      after: { minutes: [480, 480, 120], target: 40 },
      shows: "18h 00m of 40h",
    },
    {
      name: "a session deleted",
      to: "/work",
      before: [morning],
      write: `DELETE ${SESSIONS}/1`,
      answer: 204,
      make: async (user) => {
        await pick(user, "Delete session");
        await press(user, "Delete session");
      },
      after: { minutes: [480, 480], target: 40 },
      shows: "16h 00m of 40h",
    },
    {
      name: "a new weekly target",
      to: "/settings",
      before: [morning],
      write: `PUT ${TARGET}`,
      answer: { id: 1, hoursPerWeek: 30, appliesFrom: "2027-03-08" },
      make: (user) => type(user, "Weekly hours target", "30{Enter}"),
      after: { minutes: [480, 480, 180], target: 30 },
      shows: "19h 00m of 30h",
    },
  ])("shows the open week so far, and $name on the way back to it", async (row) => {
    // The date stands still, so the first answer stays fresh and only the write can replace it.
    vi.useFakeTimers({ toFake: ["Date"] });
    const snapshotPath = weekPathOf("2027-03-08");
    const before = workedWeek("2027-03-08", false, { minutes: [480, 480, 180], target: 40 });
    const { firstDay, lastDay } = periodOf("weekly", "2027-03-08");
    const { days, workedMs } = before.work ?? { days: [], workedMs: 0 };
    const { router, server, queryClient } = renderApp({
      path: "/snapshots?kind=weekly",
      now: at(14, 42),
      answers: {
        [snapshotPath]: before,
        [SESSIONS]: row.before,
        [`${SESSIONS}/week/2027-03-08`]: { firstDay, lastDay, days, workedMs, hoursTarget: 40 },
        [TARGET]: [],
        "/api/settings": [],
        "/api/backups": { lastBackupAt: null },
        "/api/chat/status": chatStatuses.missing,
        "/api/chat/cost": { dollars: 0, unpricedModels: [] },
      },
    });
    const section = await findWork();
    expect(textOf(section)).toContain(`19h 00m of 40h${AGAINST}`);
    expect(markedDays(section)).toEqual(["3h 00Wed"]);

    await act(() => router.navigate({ to: row.to }));
    server.answers[row.write] = () => {
      server.answers[snapshotPath] = workedWeek("2027-03-08", false, row.after);
      return row.answer;
    };
    await row.make(userEvent.setup());
    await waitFor(() => {
      const sent = server.requests.map(({ method, path }) => `${method} ${path}`);
      expect(sent).toContain(row.write);
      expect(queryClient.isMutating()).toBe(0);
    });

    await act(() => router.navigate({ to: "/snapshots", search: { kind: "weekly" } }));
    await screen.findByText(row.shows);
    expect(textOf(await findWork())).toContain(row.shows);
  });
});
