import type { DeliverableWithState, GoalWithStatus } from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

afterEach(() => {
  vi.useRealTimers();
});

type OwnGoal = Partial<GoalWithStatus> & Pick<GoalWithStatus, "id" | "title" | "targetDate">;

/** A made-up goal, active and on pace unless the test says otherwise. */
function goal(own: OwnGoal): GoalWithStatus {
  return {
    why: null,
    droppedAt: null,
    achievedOn: null,
    status: "active",
    progress: { finished: 1, total: 3 },
    pace: "on_pace",
    ...own,
  };
}

type OwnDeliverable = Partial<DeliverableWithState> &
  Pick<DeliverableWithState, "id" | "goalId" | "title" | "startDate" | "dueDate" | "state">;

/** A made-up deliverable. */
function deliverable(own: OwnDeliverable): DeliverableWithState {
  return { finishedOn: null, notes: null, dueAfterGoalTarget: false, movedFrom: null, ...own };
}

const marathon = goal({ id: 5, title: "Run a half marathon", targetDate: "2027-03-12" });
const longRun = deliverable({
  id: 34,
  goalId: 5,
  title: "Complete a 10-mile run",
  startDate: "2027-01-04",
  dueDate: "2027-02-14",
  state: "in_progress",
});
/** What a screen reader hears for the bar of `longRun`. */
const longRunBar = "Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb";
const passport = goal({
  id: 3,
  title: "Renew the passport",
  targetDate: "2027-03-20",
  status: "dropped",
  droppedAt: "2027-01-05T09:00:00.000Z",
});
const photos = deliverable({
  id: 8,
  goalId: 3,
  title: "Take new photos",
  startDate: "2027-01-05",
  dueDate: "2027-01-20",
  state: "in_progress",
});

const BEFORE = "Show the quarter before";
const AFTER = "Show the quarter after";

/** Thu 14 Jan 2027, in the first quarter. */
const january = new Date(2027, 0, 14, 9, 0);

async function openTimeline(
  goals: GoalWithStatus[],
  deliverables: DeliverableWithState[] = [],
  now: Date | (() => Date) = january,
  path = "/timeline",
) {
  const app = renderApp({
    path,
    now,
    answers: { "/api/goals": goals, "/api/deliverables": deliverables },
  });
  await screen.findByRole("heading", { level: 1, name: "Timeline" });
  return app;
}

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part?: ParentNode) =>
  all(slot, part).map((element) => element.textContent);
const labels = (slot: string, part: ParentNode) =>
  all(slot, part).map((element) => element.getAttribute("aria-label"));

/** The labels of the tabs that are picked. */
const pickedTabs = () =>
  [...document.querySelectorAll('[aria-pressed="true"]')].map((tab) => tab.textContent);

/** What each row shows, in order. Its bars and target are what a screen reader hears. */
const rows = () =>
  all("timeline-row").map((row) => ({
    name: texts("timeline-name", row).join(),
    heads: all("timeline-name", row).some((name) => name.classList.contains("font-semibold")),
    status: texts("status-label", row).join(),
    bars: labels("timeline-bar", row),
    target: labels("timeline-target", row),
  }));

describe("the Timeline screen", () => {
  it("shows each goal that isn't dropped over its deliverables, in the order the API gives", async () => {
    await openTimeline(
      [
        marathon,
        passport,
        goal({
          id: 2,
          title: "Pass the Spanish B1 exam",
          targetDate: "2027-03-28",
          pace: "off_pace",
        }),
      ],
      [
        deliverable({
          id: 9,
          goalId: 5,
          title: "Build a 10 km base",
          startDate: "2026-12-07",
          dueDate: "2027-01-03",
          state: "finished",
          finishedOn: "2027-01-02",
        }),
        deliverable({
          id: 5,
          goalId: 2,
          title: "Finish lessons 1 to 20",
          startDate: "2027-01-02",
          dueDate: "2027-01-10",
          state: "overdue",
        }),
        longRun,
        photos,
        deliverable({
          id: 6,
          goalId: 5,
          title: "Run a 15 km race",
          startDate: "2027-02-15",
          dueDate: "2027-03-07",
          state: "upcoming",
        }),
      ],
    );

    expect(screen.getByText("Quarter 1, 2027")).toBeDefined();
    expect(texts("timeline-month")).toEqual(["January", "February", "March"]);
    expect(texts("timeline-today-day")).toEqual(["Today, Thu 14 Jan"]);
    expect(rows()).toEqual([
      {
        name: "Run a half marathon",
        heads: true,
        status: "On pace",
        bars: ["Run a half marathon, Fri 1 Jan to Fri 12 Mar"],
        target: ["Target date, Fri 12 Mar"],
      },
      {
        name: "Build a 10 km base",
        heads: false,
        status: "Finished",
        bars: ["Build a 10 km base, finished, Mon 7 Dec 2026 to Sun 3 Jan"],
        target: [],
      },
      {
        name: "Complete a 10-mile run",
        heads: false,
        status: "In progress",
        bars: ["Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb"],
        target: [],
      },
      {
        name: "Run a 15 km race",
        heads: false,
        status: "Upcoming",
        bars: ["Run a 15 km race, upcoming, Mon 15 Feb to Sun 7 Mar"],
        target: [],
      },
      {
        name: "Pass the Spanish B1 exam",
        heads: true,
        status: "Off pace",
        bars: ["Pass the Spanish B1 exam, Fri 1 Jan to Sun 28 Mar"],
        target: ["Target date, Sun 28 Mar"],
      },
      {
        name: "Finish lessons 1 to 20",
        heads: false,
        status: "Overdue",
        bars: ["Finish lessons 1 to 20, overdue, Sat 2 Jan to Sun 10 Jan"],
        target: [],
      },
    ]);
  });

  it("keeps the row of what is outside the quarter, and gives an ended goal its status", async () => {
    await openTimeline(
      [
        goal({
          id: 1,
          title: "Learn to swim",
          targetDate: "2026-12-31",
          status: "missed",
          pace: "off_pace",
        }),
        goal({
          id: 2,
          title: "Set up the home office",
          targetDate: "2027-01-01",
          status: "achieved",
          achievedOn: "2026-12-30",
        }),
        goal({ id: 3, title: "Plant the garden", targetDate: "2027-03-31", pace: null }),
        goal({ id: 4, title: "Finish the book", targetDate: "2027-06-30" }),
      ],
      [
        deliverable({
          id: 1,
          goalId: 1,
          title: "Swim 500 m",
          startDate: "2026-11-02",
          dueDate: "2026-12-31",
          state: "overdue",
        }),
        deliverable({
          id: 2,
          goalId: 4,
          title: "Chapter 7 draft",
          startDate: "2027-04-01",
          dueDate: "2027-05-09",
          state: "upcoming",
        }),
      ],
    );

    expect(rows()).toEqual([
      { name: "Learn to swim", heads: true, status: "Missed", bars: [], target: [] },
      { name: "Swim 500 m", heads: false, status: "Overdue", bars: [], target: [] },
      {
        name: "Set up the home office",
        heads: true,
        status: "Achieved",
        bars: ["Set up the home office, Fri 1 Jan"],
        target: ["Target date, Fri 1 Jan"],
      },
      {
        name: "Plant the garden",
        heads: true,
        status: "",
        bars: ["Plant the garden, Fri 1 Jan to Wed 31 Mar"],
        target: ["Target date, Wed 31 Mar"],
      },
      {
        name: "Finish the book",
        heads: true,
        status: "On pace",
        bars: ["Finish the book, Fri 1 Jan to Wed 30 Jun"],
        target: [],
      },
      { name: "Chapter 7 draft", heads: false, status: "Upcoming", bars: [], target: [] },
    ]);
  });

  it.each([
    {
      from: "a day in the quarter",
      movedFrom: "2027-02-07",
      heard: ", moved from Sun 7 Feb",
      marks: [0, 1],
    },
    { from: "no day", movedFrom: null, heard: "", marks: [0, 0] },
    {
      from: "a day before the quarter",
      movedFrom: "2026-12-20",
      heard: ", moved from Sun 20 Dec 2026",
      marks: [0, 0],
    },
  ])("says where a due date moved from, and marks it in the quarter: $from", async (row) => {
    await openTimeline([marathon], [{ ...longRun, movedFrom: row.movedFrom }]);

    expect(rows().map(({ bars }) => bars)).toEqual([
      ["Run a half marathon, Fri 1 Jan to Fri 12 Mar"],
      [`Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb${row.heard}`],
    ]);
    const marks = all("timeline-row").map((each) => all("timeline-moved-from", each).length);
    expect(marks).toEqual(row.marks);
    const isNamed = texts("timeline-legend-item").includes("Due date before it moved");
    expect(isNamed).toBe(row.marks.includes(1));
  });

  it("shows the quarter that the clock is in", async () => {
    await openTimeline([marathon], [], new Date(2027, 4, 5, 9, 0));

    expect(screen.getByText("Quarter 2, 2027")).toBeDefined();
    expect(texts("timeline-month")).toEqual(["April", "May", "June"]);
  });

  it("steps a quarter at a time, and keeps the quarter in the address", async () => {
    const goals = [
      marathon,
      goal({ id: 7, title: "Finish the book", targetDate: "2027-06-30", pace: null }),
    ];
    const { router, unmount } = await openTimeline(goals, [], january, "/timeline?keep=yes");
    const bars = () => rows().map((row) => row.bars);
    expect(texts("stepper")).toEqual(["Jan to Mar 2027"]);

    await userEvent.click(screen.getByRole("link", { name: AFTER }));

    await screen.findByText("Apr to Jun 2027");
    expect(screen.getByText("Quarter 2, 2027")).toBeDefined();
    expect(texts("timeline-month")).toEqual(["April", "May", "June"]);
    expect(all("timeline-today")).toEqual([]);
    expect(bars()).toEqual([[], ["Finish the book, Thu 1 Apr to Wed 30 Jun"]]);
    const kept = { keep: "yes", scale: "quarter" };
    expect(router.state.location.search).toEqual({ ...kept, period: "2027-04-01" });

    await userEvent.click(screen.getByRole("link", { name: BEFORE }));

    await screen.findByText("Jan to Mar 2027");
    expect(router.state.location.search).toEqual({ ...kept, period: "2027-01-01" });

    await userEvent.click(screen.getByRole("link", { name: BEFORE }));

    await screen.findByText("Oct to Dec 2026");
    expect(screen.getByText("Quarter 4, 2026")).toBeDefined();
    expect(router.state.location.search).toEqual({ ...kept, period: "2026-10-01" });

    const { href } = router.state.location;
    unmount();
    await openTimeline(goals, [], january, href);
    expect(texts("stepper")).toEqual(["Oct to Dec 2026"]);
    expect(texts("timeline-month")).toEqual(["October", "November", "December"]);
  });

  it("steps a month at a time, and starts a goal's line on the month's first day", async () => {
    const goals = [
      marathon,
      goal({ id: 7, title: "Order a passport", targetDate: "2027-01-20", pace: null }),
    ];
    const path = "/timeline?scale=month&keep=yes";
    const { router } = await openTimeline(goals, [], january, path);
    const bars = () => rows().map((row) => row.bars);
    const kept = { keep: "yes", scale: "month" };
    expect(texts("stepper")).toEqual(["January 2027"]);
    expect(bars()).toEqual([
      ["Run a half marathon, Fri 1 Jan to Fri 12 Mar"],
      ["Order a passport, Fri 1 Jan to Wed 20 Jan"],
    ]);

    await userEvent.click(screen.getByRole("link", { name: "Show the month after" }));

    await screen.findByText("February 2027");
    expect(bars()).toEqual([["Run a half marathon, Mon 1 Feb to Fri 12 Mar"], []]);
    expect(router.state.location.search).toEqual({ ...kept, period: "2027-02-01" });

    await userEvent.click(screen.getByRole("link", { name: "Show the month before" }));

    await screen.findByText("January 2027");
    expect(router.state.location.search).toEqual({ ...kept, period: "2027-01-01" });

    await userEvent.click(screen.getByRole("link", { name: "Show the month before" }));

    await screen.findByText("December 2026");
    expect(router.state.location.search).toEqual({ ...kept, period: "2026-12-01" });
  });

  it.each([
    {
      from: "the current period",
      search: "?keep=yes",
      kept: { keep: "yes" },
      eyebrow: "Quarter 1, 2027",
      quarter: "Jan to Mar 2027",
      months: ["January", "February", "March"],
      month: "January 2027",
      weeks: ["1 Jan", "4 Jan", "11 Jan", "18 Jan", "25 Jan"],
    },
    {
      from: "the period in the address",
      search: "?period=2027-05-20&keep=yes",
      kept: { period: "2027-05-20", keep: "yes" },
      eyebrow: "Quarter 2, 2027",
      quarter: "Apr to Jun 2027",
      months: ["April", "May", "June"],
      month: "May 2027",
      // The first and the last week have too few days in May for a name.
      weeks: ["", "3 May", "10 May", "17 May", "24 May", ""],
    },
  ])("changes the scale of $from, and keeps it in the address", async (row) => {
    const expectQuarter = () => {
      expect(pickedTabs()).toEqual(["Quarter"]);
      expect(texts("stepper")).toEqual([row.quarter]);
      expect(texts("timeline-month")).toEqual(row.months);
      expect(texts("timeline-week")).toEqual([]);
    };
    const expectMonth = () => {
      expect(pickedTabs()).toEqual(["Month"]);
      expect(texts("stepper")).toEqual([row.month]);
      expect(texts("timeline-week")).toEqual(row.weeks);
      expect(texts("timeline-month")).toEqual([]);
      expect(screen.getByText(row.eyebrow)).toBeDefined();
    };
    const path = `/timeline${row.search}`;
    const first = await openTimeline([marathon], [], january, path);
    expectQuarter();
    const tabs = within(screen.getByRole("group", { name: "Scale" })).getAllByRole("button");
    expect(tabs.map((tab) => tab.textContent)).toEqual(["Month", "Quarter"]);

    await userEvent.click(screen.getByRole("button", { name: "Month" }));

    await screen.findByText(row.month);
    expectMonth();
    expect(first.router.state.location.search).toEqual({ ...row.kept, scale: "month" });

    const { href } = first.router.state.location;
    first.unmount();
    const { router } = await openTimeline([marathon], [], january, href);
    expectMonth();

    await userEvent.click(screen.getByRole("button", { name: "Quarter" }));

    await screen.findByText(row.quarter);
    expectQuarter();
    expect(router.state.location.search).toEqual({ ...row.kept, scale: "quarter" });
  });

  it.each([
    { scale: "quarter", shown: "Apr to Jun 2027", current: "Jan to Mar 2027" },
    { scale: "month", shown: "May 2027", current: "January 2027" },
  ])("goes back to the current $scale, and takes the period out of the address", async (row) => {
    const path = `/timeline?scale=${row.scale}&period=2027-05-20&keep=yes`;
    const { router } = await openTimeline([marathon], [], january, path);
    expect(texts("stepper")).toEqual([row.shown]);
    const link = screen.getByRole("link", { name: "Go to today" });
    expect(link.getAttribute("aria-current")).toBeNull();

    await userEvent.click(link);

    await screen.findByText(row.current);
    expect(texts("timeline-today-day")).toEqual(["Today, Thu 14 Jan"]);
    expect(router.state.location.href).toBe(`/timeline?scale=${row.scale}&keep=yes`);
  });

  it.each([
    "/timeline",
    "/timeline?scale=",
    "/timeline?scale=abc",
    "/timeline?period=",
    "/timeline?period=abc",
    "/timeline?period=2027-02-30",
    "/timeline?period=0000-05-01",
  ])("shows the current quarter at %s", async (path) => {
    await openTimeline([marathon], [], january, path);

    expect(pickedTabs()).toEqual(["Quarter"]);
    expect(texts("stepper")).toEqual(["Jan to Mar 2027"]);
    expect(screen.getByText("Quarter 1, 2027")).toBeDefined();
    expect(screen.getByRole("link", { name: "Go to today" })).toBeDefined();
  });

  it.each([
    { scale: "quarter", period: "0001-02-01", shown: "Jan to Mar 1", ends: "before" },
    { scale: "quarter", period: "9999-11-15", shown: "Oct to Dec 9999", ends: "after" },
    { scale: "month", period: "0001-01-15", shown: "January 1", ends: "before" },
    { scale: "month", period: "9999-12-15", shown: "December 9999", ends: "after" },
  ])("can't step past the last years it can draw, from the $scale of $period", async (row) => {
    const { scale, period, shown, ends } = row;
    await openTimeline([marathon], [], january, `/timeline?scale=${scale}&period=${period}`);

    expect(texts("stepper")).toEqual([shown]);
    const disabled = `Show the ${scale} ${ends}`;
    const button = screen.getByRole<HTMLButtonElement>("button", { name: disabled });
    expect(button.disabled).toBe(true);
    const link = `Show the ${scale} ${ends === "before" ? "after" : "before"}`;
    expect(screen.getByRole("link", { name: link })).toBeDefined();
  });

  it.each([
    { server: "moves on with it", minutesBehind: 0 },
    { server: "is a moment behind", minutesBehind: 1 },
  ])("moves on to the new day when the server $server", async ({ minutesBehind }) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const book = goal({ id: 7, title: "Finish the book", targetDate: "2027-04-30" });
    const chapter = deliverable({
      id: 12,
      goalId: 7,
      title: "Chapter 6 draft",
      startDate: "2027-03-15",
      dueDate: "2027-03-31",
      state: "in_progress",
    });
    let clock = new Date(2027, 2, 31, 23, 59);
    const { server } = await openTimeline([book], [chapter], () => clock);
    const statuses = () => rows().map(({ name, status }) => [name, status]);
    const before = [
      ["Finish the book", "On pace"],
      ["Chapter 6 draft", "In progress"],
    ];
    expect(texts("timeline-today-day")).toEqual(["Today, Wed 31 Mar"]);
    expect(statuses()).toEqual(before);

    const passMinute = async () => {
      clock = new Date(clock.getTime() + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    };
    for (let minute = 0; minute < minutesBehind; minute++) {
      await passMinute();
      expect(statuses()).toEqual(before);
    }
    server.answers["/api/goals"] = [{ ...book, pace: "off_pace" }];
    server.answers["/api/deliverables"] = [{ ...chapter, state: "overdue" }];
    await passMinute();

    expect(texts("timeline-today-day")).toEqual(["Today, Thu 1 Apr"]);
    expect(screen.getByText("Quarter 2, 2027")).toBeDefined();
    expect(texts("timeline-month")).toEqual(["April", "May", "June"]);
    await waitFor(() =>
      expect(statuses()).toEqual([
        ["Finish the book", "Off pace"],
        ["Chapter 6 draft", "Overdue"],
      ]),
    );
  });

  it.each([
    { what: "goal", part: "name", name: marathon.title, path: "/goals/5" },
    { what: "deliverable", part: "name", name: longRun.title, path: "/deliverables/34" },
    { what: "deliverable", part: "bar", name: longRunBar, path: "/deliverables/34" },
  ])("opens a $what from its $part", async ({ name, path }) => {
    const { router } = await openTimeline([marathon], [longRun]);

    await userEvent.click(screen.getByRole("link", { name }));

    await waitFor(() => expect(router.state.location.pathname).toBe(path));
  });

  it("opens a deliverable from its bar by keyboard, after its name", async () => {
    const { router } = await openTimeline([marathon], [longRun]);

    act(() => screen.getByRole("link", { name: longRun.title }).focus());
    await userEvent.tab();
    expect(document.activeElement).toBe(screen.getByRole("link", { name: longRunBar }));
    await userEvent.keyboard("{Enter}");

    await waitFor(() => expect(router.state.location.pathname).toBe("/deliverables/34"));
  });

  it("has no link in a goal's row but its name", async () => {
    await openTimeline([marathon], [longRun]);

    const [goalRow] = all("timeline-row");
    expect(labels("timeline-bar", goalRow as HTMLElement)).toHaveLength(1);
    const links = within(goalRow as HTMLElement).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual([marathon.title]);
  });

  it.each([
    { given: "no goals", goals: [], deliverables: [] },
    { given: "only a dropped goal", goals: [passport], deliverables: [photos] },
  ])("says that there is nothing to show with $given", async ({ goals, deliverables }) => {
    await openTimeline(goals, deliverables);

    expect(all("card").map((card) => texts("empty-state", card))).toEqual([["No goals to show."]]);
    expect(all("timeline")).toEqual([]);
  });
});
