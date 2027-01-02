import {
  type ApiError,
  type Day,
  daysIn,
  periodOf,
  type StressRatingWithContributors,
  type WorkSession,
  type WorkWeek,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type Answer, renderApp } from "../test/renderApp.tsx";
import { textOf } from "../test/textOf.ts";

const path = "/api/work-sessions";
const weekPath = `${path}/week/2027-01-11`;

/** A time on Thu 14 Jan, or on another day of that month. */
const at = (hours: number, minutes: number, seconds = 0, date = 14) =>
  new Date(2027, 0, date, hours, minutes, seconds);

/** A made-up session, which runs when it has no end. */
const session = (id: number, start: Date, end?: Date): WorkSession => ({
  id,
  startedAt: start.toISOString(),
  endedAt: end?.toISOString() ?? null,
});

const morning = session(1, at(8, 2), at(11, 37));
const afternoon = session(2, at(13, 5), at(17, 50));
const running = session(2, at(13, 5));

const ratingsPath = "/api/stress-ratings";
/** A made-up stress check-in, which Work never shows. */
const checkIn: StressRatingWithContributors = {
  id: 1,
  level: 4,
  ratedAt: at(14, 20).toISOString(),
  note: null,
  adding: [],
  relieving: [],
};

/** The week from this Monday with these minutes worked from then on, and none on the days after them. */
function weekOf(
  minutes: number[],
  hoursTarget: number | null = null,
  monday: Day = "2027-01-11",
): WorkWeek {
  const period = periodOf("weekly", monday);
  const { firstDay, lastDay } = period;
  const days = daysIn(period).map((day, index) => ({
    day,
    workedMs: (minutes[index] ?? 0) * 60_000,
  }));
  const workedMs = days.reduce((sum, day) => sum + day.workedMs, 0);
  return { firstDay, lastDay, days, workedMs, hoursTarget };
}

/** The Mondays of the three weeks before that of 11 Jan, newest first. */
const pastMondays = ["2027-01-04", "2026-12-28", "2026-12-21"] as const;
const pastPaths = pastMondays.map((monday) => `${path}/week/${monday}`);
const [lastWeekPath = ""] = pastPaths;

async function openWork(
  sessions: WorkSession[],
  now: Date | (() => Date) = at(14, 42),
  week: Answer = weekOf([]),
  past: Answer[] = pastMondays.map((monday) => weekOf([], null, monday)),
) {
  const pastAnswers = Object.fromEntries(pastPaths.map((path, index) => [path, past[index]]));
  const answers = {
    [path]: sessions,
    [weekPath]: week,
    ...pastAnswers,
    // There to be found, should Work ever ask for it.
    [ratingsPath]: [checkIn],
  };
  const app = renderApp({ path: "/work", now, answers });
  await screen.findByRole("heading", { level: 1, name: "Work" });
  return app;
}

/** The elements of this `data-slot` in a part of the page. */
const all = (part: ParentNode, slot: string) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];

const cardHeading = (name: string) => screen.queryByRole("heading", { level: 2, name });

/** The card with this title, once it has its answer. */
async function findCard(name: string): Promise<HTMLElement> {
  const card = (await screen.findByRole("heading", { level: 2, name })).closest("section");
  if (!card) {
    throw new Error("no card around the heading");
  }
  return card;
}

const findWeekCard = () => findCard("This week");

/** What the card of the week says: its large figure, and what shows under each day's bar. */
async function week() {
  const card = await findWeekCard();
  return {
    value: card.querySelector('[data-slot="figure"] > span')?.textContent,
    days: all(card, "day-bars-count").map(({ textContent }) => textContent),
  };
}

function clockCard(): HTMLElement {
  const card = document.querySelector<HTMLElement>('[data-slot="time-clock"]');
  if (!card) {
    throw new Error("no clock on the page");
  }
  return card;
}

/** What the clock card says, and whether its status is a label with an icon or plain text. */
function clock() {
  const card = clockCard();
  const [value, label] = [...card.querySelectorAll('[data-slot="figure"] > span')].map(
    ({ textContent }) => textContent,
  );
  return {
    status: card.querySelector('[data-slot="time-clock-status"]')?.textContent,
    hasLabel: card.querySelector('[data-slot="status-label"]') !== null,
    value,
    label,
    buttons: within(card)
      .getAllByRole("button")
      .map(({ textContent }) => textContent),
  };
}

/** What the card of today's sessions says: its caption, and its rows or the sentence in their place. */
function sessionsCard() {
  const heading = screen.getByRole("heading", { level: 2, name: "Today's sessions" });
  const card = heading.closest("section") ?? heading;
  const textIn = (part: Element, slot: string) =>
    part.querySelector(`[data-slot="${slot}"]`)?.textContent ?? null;
  return {
    caption: textIn(card, "card-caption"),
    empty: textIn(card, "empty-state"),
    rows: [...card.querySelectorAll('[data-slot="list-row"]')].map((row) => {
      const after = row.querySelectorAll('[data-slot="list-row-after"] > *');
      return {
        title: textIn(row, "list-row-title"),
        detail: textIn(row, "list-row-detail"),
        // In their order: the status, the length and the menu, whose button has a name and no text.
        after: [...after].map((part) => [
          part.getAttribute("data-slot"),
          part.getAttribute("aria-label") ?? part.textContent,
        ]),
      };
    }),
  };
}

const runningLabel = ["status-label", "Running"];
const lengthOf = (text: string) => ["list-row-value", text];
const menuName = (title: string) => `Open the menu for the session ${title}`;
const menuOf = (title: string) => ["menu", menuName(title)];

const button = () => within(clockCard()).getByRole<HTMLButtonElement>("button");

afterEach(() => {
  vi.useRealTimers();
});

describe("the Work screen", () => {
  it.each([
    {
      state: "a running session after a finished one",
      sessions: [morning, running],
      now: at(14, 42),
      shows: {
        status: "Clocked in since 13:05",
        hasLabel: true,
        value: "1h 37m",
        label: "this session · 5h 12m today",
        buttons: ["Clock out"],
      },
      lists: {
        caption: "2 sessions",
        empty: null,
        rows: [
          {
            title: "08:02 to 11:37",
            detail: null,
            after: [lengthOf("3h 35m"), menuOf("08:02 to 11:37")],
          },
          {
            title: "13:05 to now",
            detail: null,
            after: [runningLabel, lengthOf("1h 37m"), menuOf("13:05 to now")],
          },
        ],
      },
    },
    {
      state: "a session that runs since an earlier day",
      sessions: [session(1, at(22, 10, 0, 13))],
      now: at(14, 42),
      shows: {
        status: "Clocked in since Wed 13 Jan, 22:10",
        hasLabel: true,
        value: "16h 32m",
        label: "this session · 14h 42m today",
        buttons: ["Clock out"],
      },
      lists: {
        caption: "1 session",
        empty: null,
        rows: [
          {
            title: "Wed 13 Jan, 22:10 to now",
            detail: "14h 42m of it today",
            after: [runningLabel, lengthOf("16h 32m"), menuOf("Wed 13 Jan, 22:10 to now")],
          },
        ],
      },
    },
    {
      state: "a finished session that began on an earlier day",
      sessions: [session(1, at(22, 10, 0, 13), at(1, 30))],
      now: at(14, 42),
      shows: {
        status: "Clocked out at 01:30",
        hasLabel: false,
        value: "1h 30m",
        label: "worked today, in 1 session",
        buttons: ["Clock in"],
      },
      lists: {
        caption: "1 session",
        empty: null,
        rows: [
          {
            title: "Wed 13 Jan, 22:10 to 01:30",
            detail: "1h 30m of it today",
            after: [lengthOf("3h 20m"), menuOf("Wed 13 Jan, 22:10 to 01:30")],
          },
        ],
      },
    },
    {
      state: "two finished sessions, the one that ended last first",
      sessions: [afternoon, morning],
      now: at(18, 0),
      shows: {
        status: "Clocked out at 17:50",
        hasLabel: false,
        value: "8h 20m",
        label: "worked today, in 2 sessions",
        buttons: ["Clock in"],
      },
      // The order is the server's, which gives them by start.
      lists: {
        caption: "2 sessions",
        empty: null,
        rows: [
          {
            title: "13:05 to 17:50",
            detail: null,
            after: [lengthOf("4h 45m"), menuOf("13:05 to 17:50")],
          },
          {
            title: "08:02 to 11:37",
            detail: null,
            after: [lengthOf("3h 35m"), menuOf("08:02 to 11:37")],
          },
        ],
      },
    },
    {
      state: "one finished session",
      sessions: [morning],
      now: at(12, 0),
      shows: {
        status: "Clocked out at 11:37",
        hasLabel: false,
        value: "3h 35m",
        label: "worked today, in 1 session",
        buttons: ["Clock in"],
      },
      lists: {
        caption: "1 session",
        empty: null,
        rows: [
          {
            title: "08:02 to 11:37",
            detail: null,
            after: [lengthOf("3h 35m"), menuOf("08:02 to 11:37")],
          },
        ],
      },
    },
    {
      state: "no session",
      sessions: [],
      now: at(8, 0),
      shows: {
        status: "Not clocked in",
        hasLabel: false,
        value: "–",
        label: "no sessions today",
        buttons: ["Clock in"],
      },
      lists: { caption: null, empty: "No sessions today.", rows: [] },
    },
  ])("shows $state", async ({ sessions, now, shows, lists }) => {
    const { server } = await openWork(sessions, now);

    expect(clock()).toEqual(shows);
    expect(sessionsCard()).toEqual(lists);
    expect(screen.getByText("Thu 14 Jan")).toBeTruthy();
    expect(server.requests.map(({ path, search }) => path + search)).toEqual([
      weekPath,
      ...pastPaths,
      `${path}?day=2027-01-14`,
      "/api/settings",
    ]);
  });

  it("shows a clock in and a clock out on another device within 10 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWork([]);
    expect(clock().status).toBe("Not clocked in");
    expect(await week()).toEqual({ value: "–", days: ["–", "–", "–", "–", "–", "–", "–"] });

    server.answers[path] = [running];
    // The other device added a session on Monday too.
    server.answers[weekPath] = weekOf([60, 0, 0, 97]);
    // And one that ran over midnight into it, so that some of it is in the week before.
    server.answers[lastWeekPath] = weekOf([0, 0, 0, 0, 0, 0, 30], null, pastMondays[0]);
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(all(await findCard("Past weeks"), "amount-row")[0]?.textContent).toBe(
      "4 to 10 Jan0h 30m",
    );
    expect(clock()).toMatchObject({ status: "Clocked in since 13:05", value: "1h 37m" });
    expect(await week()).toEqual({
      value: "2h 37m",
      days: ["1h 00", "–", "–", "1h 37", "–", "–", "–"],
    });

    server.answers[path] = [session(2, at(13, 5), at(14, 41))];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(clock()).toMatchObject({ status: "Clocked out at 14:41", value: "1h 36m" });
  });

  it("counts a new minute within a second, so that two devices show the same", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let now = at(14, 41, 59);
    // The server's own figure for today is from another moment, and isn't the one that shows.
    await openWork([running], () => now, weekOf([485, 0, 0, 90]));
    expect(clock()).toMatchObject({ value: "1h 36m", label: "this session · 1h 36m today" });
    const menu = menuOf("13:05 to now");
    expect(sessionsCard().rows[0]?.after).toEqual([runningLabel, lengthOf("1h 36m"), menu]);
    expect(await week()).toEqual({
      value: "9h 41m",
      days: ["8h 05", "–", "–", "1h 36", "–", "–", "–"],
    });

    now = at(14, 42);
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(clock()).toMatchObject({ value: "1h 37m", label: "this session · 1h 37m today" });
    expect(sessionsCard().rows[0]?.after).toEqual([runningLabel, lengthOf("1h 37m"), menu]);
    expect(await week()).toEqual({
      value: "9h 42m",
      days: ["8h 05", "–", "–", "1h 37", "–", "–", "–"],
    });
  });

  const under = {
    sessions: [morning, running],
    worked: [485, 460, 518, 312],
    days: ["8h 05", "7h 40", "8h 38", "5h 12", "–", "–", "–"],
  };
  const over = {
    sessions: [morning, running],
    worked: [720, 720, 718, 312],
    days: ["12h 00", "12h 00", "11h 58", "5h 12", "–", "–", "–"],
  };
  const none = { sessions: [], worked: [], days: ["–", "–", "–", "–", "–", "–", "–"] };
  const against = "worked against the weekly target";

  it.each([
    { ...under, name: "under its target", target: 40, value: "29h 35m of 40h", label: against },
    { ...over, name: "over its target", target: 40, value: "41h 10m of 40h", label: against },
    {
      ...none,
      name: "with a target and nothing worked",
      target: 40,
      value: "0h 00m of 40h",
      label: against,
    },
    {
      ...under,
      name: "with no target",
      target: null,
      value: "29h 35m",
      label: "worked this week",
    },
    {
      ...none,
      name: "with no target and nothing worked",
      target: null,
      value: "–",
      label: "worked this week",
    },
  ])("shows a week $name after the sessions, also on the phone", async (row) => {
    await openWork(row.sessions, undefined, weekOf(row.worked, row.target));
    const card = await findWeekCard();

    const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
    const bars = row.days.flatMap((text, index) => [text, weekdays[index]]);
    // All of it, so that there are no other words.
    expect(textOf(card)).toBe(
      ["This week", "11 to 17 Jan", row.value, row.label, ...bars].join(""),
    );
    const marked = all(card, "day-bars-today").map((mark) =>
      mark.closest('[data-slot="day-bars-day"]'),
    );
    expect(marked.map((day) => day?.textContent)).toEqual([`${row.days[3]}Thu`]);

    const progress = within(card).queryByRole("progressbar");
    expect(progress?.getAttribute("aria-valuetext")).toBe(row.target ? row.value : undefined);
    expect(all(card, "progress-bar-target").map(({ style }) => style.left)).toEqual(
      row.target ? ["80%"] : [],
    );

    const side = card.closest("aside");
    expect(side?.previousElementSibling?.contains(clockCard())).toBe(true);
    expect(side?.previousElementSibling?.textContent).toContain("Today's sessions");
    expect(side?.classList.contains("flex")).toBe(true);
    expect(side?.classList.contains("hidden")).toBe(false);
  });

  it("looks the same under the target and over it", async () => {
    const looks = [];
    for (const { sessions, worked } of [under, over]) {
      const { unmount } = await openWork(sessions, undefined, weekOf(worked, 40));
      const card = await findWeekCard();
      looks.push(
        [...all(card, "figure"), ...all(card, "progress-bar")]
          .flatMap((part) => [part, ...part.querySelectorAll("*")])
          .map((part) => part.getAttribute("class")),
      );
      unmount();
    }
    expect(looks[0]?.length).toBeGreaterThan(0);
    expect(looks[1]).toEqual(looks[0]);
  });

  /** Past weeks with these minutes and targets, newest first. */
  const pastWeeksOf = (weeks: { worked: number[]; target: number | null }[]) =>
    weeks.map(({ worked, target }, index) => weekOf(worked, target, pastMondays[index]));

  const overAndUnder = [
    { worked: [720, 720, 718, 312], target: 40 },
    { worked: [450, 450, 450], target: 40 },
    { worked: [480, 480, 480, 480, 365], target: 45 },
  ];

  it.each([
    {
      name: "over and under the targets they had",
      weeks: overAndUnder,
      amounts: ["41h 10m of 40h", "22h 30m of 40h", "38h 05m of 45h"],
      bars: [
        { of: "4 to 10 Jan", now: "2470", text: "41h 10m of 40h", mark: "80%" },
        { of: "28 Dec 2026 to 3 Jan", now: "1350", text: "22h 30m of 40h", mark: "80%" },
        { of: "21 to 27 Dec 2026", now: "2285", text: "38h 05m of 45h", mark: "90%" },
      ],
    },
    {
      name: "with nothing worked or no target",
      weeks: [
        { worked: [], target: 40 },
        { worked: [450, 450, 450], target: null },
        { worked: [], target: null },
      ],
      amounts: ["0h 00m of 40h", "22h 30m", "–"],
      bars: [{ of: "4 to 10 Jan", now: "0", text: "0h 00m of 40h", mark: "80%" }],
    },
  ])("shows the past three weeks $name, also on the phone", async ({ weeks, amounts, bars }) => {
    await openWork([morning], undefined, weekOf([485], 36), pastWeeksOf(weeks));
    const card = await findCard("Past weeks");

    const names = ["4 to 10 Jan", "28 Dec 2026 to 3 Jan", "21 to 27 Dec 2026"];
    const rows = names.flatMap((name, index) => [name, amounts[index]]);
    // All of it, so that there are no other words.
    expect(textOf(card)).toBe(["Past weeks", "All snapshots", ...rows].join(""));
    expect(
      within(card)
        .queryAllByRole("progressbar")
        .map((bar) => ({
          label: bar.getAttribute("aria-label"),
          now: bar.getAttribute("aria-valuenow"),
          max: bar.getAttribute("aria-valuemax"),
          text: bar.getAttribute("aria-valuetext"),
          mark: all(bar, "progress-bar-target")[0]?.style.left,
        })),
    ).toEqual(
      bars.map(({ of, ...bar }) => ({ label: `Hours worked, ${of}`, max: "3000", ...bar })),
    );

    expect(card.previousElementSibling).toBe(await findWeekCard());
    const side = card.closest("aside");
    expect(side?.classList.contains("flex")).toBe(true);
    expect(side?.classList.contains("hidden")).toBe(false);
  });

  it("looks the same for a past week under its target and one over it", async () => {
    await openWork([morning], undefined, undefined, pastWeeksOf(overAndUnder));
    const [overRow, underRow] = all(await findCard("Past weeks"), "amount-row").map((row) =>
      [row, ...row.querySelectorAll("*")].map((part) => part.getAttribute("class")),
    );
    expect(overRow?.length).toBeGreaterThan(1);
    expect(underRow).toEqual(overRow);
  });

  it("opens the weekly snapshots from the past weeks", async () => {
    const { router } = await openWork([morning]);
    const card = await findCard("Past weeks");

    await userEvent.setup().click(within(card).getByRole("link", { name: "All snapshots" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/snapshots"));
    expect(router.state.location.search).toEqual({ kind: "weekly" });
  });

  const weekCards = [
    { title: "This week", other: "Past weeks", answeredBy: weekPath },
    { title: "Past weeks", other: "This week", answeredBy: pastPaths[1] ?? "" },
  ];

  it.each(weekCards)("shows the rest without $title while that loads", async (row) => {
    const never = () => new Promise(() => {});
    const past = pastMondays.map((monday) => weekOf([], null, monday));
    await openWork(
      [morning],
      undefined,
      row.answeredBy === weekPath ? never : weekOf([]),
      pastPaths.map((path, index) => (row.answeredBy === path ? never : past[index])),
    );

    await findCard(row.other);
    expect(clock().value).toBe("3h 35m");
    expect(sessionsCard().rows).toHaveLength(1);
    expect(cardHeading(row.title)).toBeNull();
  });

  it.each(weekCards)("drops only $title when it can't be read again", async (row) => {
    const { server, queryClient } = await openWork([morning]);
    await findCard(row.title);

    server.answers[row.answeredBy] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(cardHeading(row.title)).toBeNull());
    expect(cardHeading(row.other)).not.toBeNull();
    expect(clock().value).toBe("3h 35m");
    expect(sessionsCard().rows).toHaveLength(1);
  });

  const clockIn = {
    press: "Clock in",
    write: `POST ${path}/clock-in`,
    before: [morning],
    after: [morning, session(2, at(14, 42))],
    status: "Clocked in since 14:42",
    next: "Clock out",
    nextWrite: `POST ${path}/clock-out`,
  };
  const clockOut = {
    press: "Clock out",
    write: `POST ${path}/clock-out`,
    before: [running],
    after: [session(2, at(13, 5), at(14, 42))],
    status: "Clocked out at 14:42",
    next: "Clock in",
    nextWrite: `POST ${path}/clock-in`,
  };

  it.each([clockIn, clockOut])("saves $press, with the button off meanwhile", async (row) => {
    const { server } = await openWork(row.before);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.answers[row.write] = async () => {
      await held;
      server.answers[path] = row.after;
      return row.after.at(-1);
    };

    await userEvent.click(button());
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(button().textContent).toBe(row.press);
    release();

    await waitFor(() => expect(button().disabled).toBe(false));
    expect(clock()).toMatchObject({ status: row.status, buttons: [row.next] });
    expect(
      server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`),
    ).toEqual([row.write]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([clockIn, clockOut])("takes a double press of $press as one", async (row) => {
    const { server, queryClient } = await openWork(row.before);
    server.answers[row.write] = () => {
      server.answers[path] = row.after;
      return row.after.at(-1);
    };
    server.answers[row.nextWrite] = row.after.at(-1);

    await userEvent.click(button());
    await waitFor(() => {
      expect(button().textContent).toBe(row.next);
      expect(queryClient.isMutating()).toBe(0);
    });
    await userEvent.click(button());

    await waitFor(() => expect(button().disabled).toBe(false));
    expect(
      server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`),
    ).toEqual([row.write]);
  });

  it("says nothing about stress, also once John clocks out", async () => {
    const { server } = await openWork(clockOut.before);
    server.answers[clockOut.write] = () => {
      server.answers[path] = clockOut.after;
      return clockOut.after.at(-1);
    };
    const stress = /stress|check.?in/i;
    expect(screen.getByRole("main").textContent).not.toMatch(stress);

    await userEvent.click(button());
    await waitFor(() => {
      expect(button().textContent).toBe(clockOut.next);
      expect(button().disabled).toBe(false);
    });

    expect(screen.getByRole("main").textContent).not.toMatch(stress);
    // A toast has the role of a dialog too.
    expect(screen.queryAllByRole("dialog")).toEqual([]);
    expect(all(document, "toast")).toEqual([]);
    expect(server.requests.filter((request) => request.path === ratingsPath)).toEqual([]);
  });

  const refused = (error: string, code: string) => ({
    how: "the server refuses, since the other device was first",
    answer: Response.json({ error, code } satisfies ApiError, { status: 409 }),
    says: error,
  });
  const unanswered = (did: string) => ({
    how: "the server doesn't answer, though it was saved",
    answer: new TypeError("Failed to fetch"),
    says: `The server didn't answer when you ${did}. The clock shows whether it was saved.`,
  });

  const refusedIn = {
    ...clockIn,
    ...refused("You are already clocked in.", "already_clocked_in"),
    later: [morning, session(2, at(14, 42), at(14, 50))],
    laterStatus: "Clocked out at 14:50",
  };
  const refusedOut = {
    ...clockOut,
    ...refused("You are not clocked in.", "not_clocked_in"),
    later: [session(2, at(13, 5), at(14, 42)), session(3, at(14, 50))],
    laterStatus: "Clocked in since 14:50",
  };
  const failing = [
    refusedIn,
    refusedOut,
    { ...refusedIn, ...unanswered("clocked in") },
    { ...refusedOut, ...unanswered("clocked out") },
  ];

  it.each(failing)(
    "takes the line away once the clock changes again, after $press when $how",
    async (row) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { server } = await openWork(row.before);
      server.answers[row.write] = () => {
        server.answers[path] = row.after;
        return row.answer;
      };
      await userEvent.click(button());
      if (row.answer instanceof Error) {
        await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
        await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      }
      await screen.findByRole("alert");

      // Reading the same again leaves it there.
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(screen.getByRole("alert").textContent).toBe(row.says);

      server.answers[path] = row.later;
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(clock().status).toBe(row.laterStatus);
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each([refusedIn, refusedOut])(
    "leaves no line when the clock has changed back already, after $press when $how",
    async (row) => {
      const { server } = await openWork(row.before);
      server.answers[row.write] = () => {
        server.answers[path] = row.later;
        return row.answer;
      };

      await userEvent.click(button());

      await waitFor(() => expect(clock().status).toBe(row.laterStatus));
      await waitFor(() => expect(button().disabled).toBe(false));
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each(failing)("says why until the next press, after $press when $how", async (row) => {
    const { server } = await openWork(row.before);
    server.answers[row.write] = () => {
      server.answers[path] = row.after;
      return row.answer;
    };

    await userEvent.click(button());
    if (row.answer instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    const header = document.querySelector('[data-slot="page-header"]');
    expect(header?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(clockCard())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(clock()).toMatchObject({ status: row.status, buttons: [row.next] });

    server.answers[row.nextWrite] = () => new Promise(() => {});
    await userEvent.click(button());
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

type User = ReturnType<typeof userEvent.setup>;

/** What is filled in, with a day as the picker shows it. What is left out stays as it is. */
type Filled = { startDay?: string; startTime?: string; endDay?: string; endTime?: string };

const named = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const timeField = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const addDialog = () => screen.queryByRole("dialog", { name: "Add session" });
const toasts = () =>
  [...document.querySelectorAll('[data-slot="toast"] p')].map(({ textContent }) => textContent);

/** The button that shows the day of a date picker, whichever day that is. */
const dayField = (label: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name: new RegExp(`^${label}, `) });

/** What the fields hold, which are only the two of the start for a running session. */
const shown = () => ({
  startDay: dayField("Start day").textContent,
  startTime: timeField("Start time").value,
  ...(screen.queryByText("End day") || screen.queryByText("End time")
    ? { endDay: dayField("End day").textContent, endTime: timeField("End time").value }
    : {}),
});

const afresh = { startDay: "Thu 14 Jan", startTime: "", endDay: "Thu 14 Jan", endTime: "" };

async function pickDay(user: User, label: string, day: string) {
  await user.click(dayField(label));
  await user.click(await screen.findByRole("button", { name: day }));
  await screen.findByRole("button", { name: `${label}, ${day}` });
}

async function setTime(user: User, label: string, time: string) {
  await user.clear(timeField(label));
  await user.type(timeField(label), time);
}

async function fill(user: User, { startDay, startTime, endDay, endTime }: Filled) {
  if (startDay) {
    await pickDay(user, "Start day", startDay);
  }
  if (startTime) {
    await setTime(user, "Start time", startTime);
  }
  if (endDay) {
    await pickDay(user, "End day", endDay);
  }
  if (endTime) {
    await setTime(user, "End time", endTime);
  }
}

/** Opens Work on Thu 14 Jan, 14:42, with one session, and then the dialog that adds another. */
async function openAddSession() {
  const app = await openWork([morning]);
  const user = userEvent.setup();
  const open = async () => {
    await user.click(named("Add session"));
    return screen.findByRole("dialog", { name: "Add session" });
  };
  const posts = () => app.server.requests.filter(({ method }) => method === "POST");
  return { ...app, user, open, dialog: await open(), posts };
}

describe("adding a session", () => {
  it("waits for the answer, then shows it in the list and in today's total", async () => {
    const { user, server, dialog, posts } = await openAddSession();
    const added = session(2, at(6, 0), at(6, 30));
    let answer = () => {};
    server.answers[`POST ${path}`] = () =>
      new Promise((resolve) => {
        answer = () => {
          server.answers[path] = [added, morning];
          resolve(Response.json(added, { status: 201 }));
        };
      });

    const labels = [...dialog.querySelectorAll('[data-slot="field-label"]')];
    expect(labels.map(({ textContent }) => textContent)).toEqual([
      "Start day",
      "Start time",
      "End day",
      "End time",
    ]);
    expect(shown()).toEqual(afresh);

    await fill(user, { startTime: "06:00", endTime: "06:30" });
    await user.click(named("Add session"));

    await waitFor(() => expect(named("Add session").disabled).toBe(true));
    // What is changed now would be lost when the answer closes the dialog.
    for (const control of [
      dayField("Start day"),
      timeField("Start time"),
      dayField("End day"),
      timeField("End time"),
      named("Cancel"),
    ]) {
      expect(control.disabled).toBe(true);
    }

    answer();
    await waitFor(() => expect(addDialog()).toBeNull());
    expect(sessionsCard()).toEqual({
      caption: "2 sessions",
      empty: null,
      rows: [
        {
          title: "06:00 to 06:30",
          detail: null,
          after: [lengthOf("0h 30m"), menuOf("06:00 to 06:30")],
        },
        {
          title: "08:02 to 11:37",
          detail: null,
          after: [lengthOf("3h 35m"), menuOf("08:02 to 11:37")],
        },
      ],
    });
    expect(clock()).toMatchObject({ value: "4h 05m", label: "worked today, in 2 sessions" });
    expect(posts().map(({ path, body }) => [path, body])).toEqual([
      [path, { startedAt: added.startedAt, endedAt: added.endedAt }],
    ]);
    expect(toasts()).toEqual([]);
  });

  it("moves the end day with the start day while the two are the same", async () => {
    const { user } = await openAddSession();

    await pickDay(user, "Start day", "Tue 12 Jan");
    expect(shown()).toMatchObject({ startDay: "Tue 12 Jan", endDay: "Tue 12 Jan" });

    await pickDay(user, "End day", "Wed 13 Jan");
    await pickDay(user, "Start day", "Mon 11 Jan");
    expect(shown()).toMatchObject({ startDay: "Mon 11 Jan", endDay: "Wed 13 Jan" });
  });

  const noStart = ["Start time", "Enter a start time."];
  const noEnd = ["End time", "Enter an end time."];
  const endFirst = ["End time", "A session can't end before it starts."];

  it.each<{ name: string; filled: Filled; errors: string[][] }>([
    { name: "no times", filled: {}, errors: [noStart, noEnd] },
    { name: "no start time", filled: { endTime: "06:30" }, errors: [noStart] },
    { name: "no end time", filled: { startTime: "06:00" }, errors: [noEnd] },
    {
      name: "an end earlier that day",
      filled: { startTime: "06:30", endTime: "06:00" },
      errors: [endFirst],
    },
    {
      name: "an end on the day before",
      filled: { startTime: "06:00", endDay: "Wed 13 Jan", endTime: "06:30" },
      errors: [endFirst],
    },
  ])("says what is wrong and sends nothing, with $name", async ({ filled, errors }) => {
    const { user, dialog, posts } = await openAddSession();
    const errorsShown = () =>
      [...dialog.querySelectorAll('[data-slot="field-error"]')].map((error) => [
        error.closest('[data-slot="field"]')?.querySelector("label")?.textContent,
        error.textContent,
      ]);
    await fill(user, filled);
    expect(errorsShown()).toEqual([]);

    await user.click(named("Add session"));

    await waitFor(() => expect(errorsShown()).toEqual(errors));
    expect(posts()).toEqual([]);
    expect(addDialog()).not.toBeNull();
  });

  it.each<{ refusal: ApiError; endTime: string }>([
    {
      refusal: { error: "This session overlaps another one.", code: "session_overlap" },
      endTime: "09:00",
    },
    {
      refusal: { error: "A session can't be in the future.", code: "session_in_future" },
      endTime: "23:00",
    },
  ])("keeps what was typed when the server says: $refusal.error", async ({ refusal, endTime }) => {
    const { user, server, open, dialog } = await openAddSession();
    server.answers[`POST ${path}`] = Response.json(refusal, { status: 409 });
    const filled = { startDay: "Wed 13 Jan", startTime: "22:00", endDay: "Thu 14 Jan", endTime };
    await fill(user, filled);
    await user.click(named("Add session"));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(shown()).toEqual(filled);

    await user.click(named("Cancel"));
    await waitFor(() => expect(addDialog()).toBeNull());
    await open();
    expect(shown()).toEqual(afresh);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("makes way for the unreachable screen, and is back with what was typed", async () => {
    const { user, server } = await openAddSession();
    server.answers[`POST ${path}`] = new TypeError("Failed to fetch");
    await fill(user, { startTime: "06:00", endTime: "06:30" });
    await user.click(named("Add session"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await waitFor(() => expect(addDialog()).toBeNull());

    await user.click(named("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Add session" });
    expect(shown()).toEqual({ ...afresh, startTime: "06:00", endTime: "06:30" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this session may already be saved. Check the list before you add it again.",
    );
  });

  it.each<{ name: string; filled: Filled; added: WorkSession; listed: boolean; says: string[] }>([
    {
      name: "one day before today",
      filled: { startDay: "Wed 13 Jan", startTime: "09:00", endTime: "10:00" },
      added: session(2, at(9, 0, 0, 13), at(10, 0, 0, 13)),
      listed: false,
      says: ["Session added on Wed 13 Jan."],
    },
    {
      name: "two days before today",
      filled: {
        startDay: "Tue 12 Jan",
        startTime: "22:00",
        endDay: "Wed 13 Jan",
        endTime: "01:30",
      },
      added: session(2, at(22, 0, 0, 12), at(1, 30, 0, 13)),
      listed: false,
      says: ["Session added on Tue 12 Jan."],
    },
    {
      name: "yesterday and today",
      filled: {
        startDay: "Wed 13 Jan",
        startTime: "22:00",
        endDay: "Thu 14 Jan",
        endTime: "01:30",
      },
      added: session(2, at(22, 0, 0, 13), at(1, 30)),
      listed: true,
      says: [],
    },
  ])("says where a session went that isn't in the list, on $name", async (row) => {
    const { user, server, posts } = await openAddSession();
    server.answers[`POST ${path}`] = () => {
      server.answers[path] = row.listed ? [row.added, morning] : [morning];
      return Response.json(row.added, { status: 201 });
    };
    await fill(user, row.filled);
    await user.click(named("Add session"));

    await waitFor(() => expect(addDialog()).toBeNull());
    await waitFor(() => expect(toasts()).toEqual(row.says));
    expect(sessionsCard().rows).toHaveLength(row.listed ? 2 : 1);
    expect(posts().map(({ body }) => body)).toEqual([
      { startedAt: row.added.startedAt, endedAt: row.added.endedAt },
    ]);
  });
});

/** Opens the menu of the row with this title, and picks one of its two items. */
async function pick(user: User, title: string, item: "Edit session" | "Delete session") {
  await user.click(named(menuName(title)));
  const items = await screen.findAllByRole("menuitem");
  expect(items.map(({ textContent }) => textContent)).toEqual(["Edit session", "Delete session"]);
  await user.click(screen.getByRole("menuitem", { name: item }));
}

const editDialog = () => screen.queryByRole("dialog", { name: "Edit session" });

/** Opens Work with these sessions, and then the dialog that edits the one with this title. */
async function openEditSession(sessions: WorkSession[], title: string) {
  const app = await openWork(sessions);
  const user = userEvent.setup();
  const open = async () => {
    await pick(user, title, "Edit session");
    return screen.findByRole("dialog", { name: "Edit session" });
  };
  const patches = () =>
    app.server.requests
      .filter(({ method }) => method === "PATCH")
      .map(({ path, body }) => [path, body]);
  return { ...app, user, open, dialog: await open(), patches };
}

describe("editing a session", () => {
  // Saved by the clock, so with seconds.
  const clocked = session(1, at(8, 2, 50), at(11, 37, 20));
  const clockedIn = session(1, at(13, 5, 40));
  const title = "08:02 to 11:37";
  const filledIn = {
    startDay: "Thu 14 Jan",
    startTime: "08:02",
    endDay: "Thu 14 Jan",
    endTime: "11:37",
  };

  it.each<{
    name: string;
    before: WorkSession;
    title: string;
    first: Filled;
    filled: Filled;
    sent: { startedAt?: string; endedAt?: string };
    after: WorkSession;
    row?: { title: string; detail: string | null; after: string[][] };
    clock: { value: string; label: string };
    says: string[];
  }>([
    {
      name: "only the end",
      before: clocked,
      title,
      first: filledIn,
      filled: { endTime: "11:27" },
      sent: { endedAt: at(11, 27).toISOString() },
      after: session(1, at(8, 2, 50), at(11, 27)),
      row: {
        title: "08:02 to 11:27",
        detail: null,
        after: [lengthOf("3h 25m"), menuOf("08:02 to 11:27")],
      },
      clock: { value: "3h 25m", label: "worked today, in 1 session" },
      says: [],
    },
    {
      name: "only the start",
      before: clocked,
      title,
      first: filledIn,
      filled: { startTime: "08:12" },
      sent: { startedAt: at(8, 12).toISOString() },
      after: session(1, at(8, 12), at(11, 37, 20)),
      row: {
        title: "08:12 to 11:37",
        detail: null,
        after: [lengthOf("3h 25m"), menuOf("08:12 to 11:37")],
      },
      clock: { value: "3h 25m", label: "worked today, in 1 session" },
      says: [],
    },
    {
      name: "the start of a running one",
      before: clockedIn,
      title: "13:05 to now",
      first: { startDay: "Thu 14 Jan", startTime: "13:05" },
      filled: { startTime: "12:55" },
      sent: { startedAt: at(12, 55).toISOString() },
      after: session(1, at(12, 55)),
      row: {
        title: "12:55 to now",
        detail: null,
        after: [runningLabel, lengthOf("1h 47m"), menuOf("12:55 to now")],
      },
      clock: { value: "1h 47m", label: "this session · 1h 47m today" },
      says: [],
    },
    {
      name: "the day of both",
      before: clocked,
      title,
      first: filledIn,
      filled: { startDay: "Wed 13 Jan" },
      sent: {
        startedAt: at(8, 2, 0, 13).toISOString(),
        endedAt: at(11, 37, 0, 13).toISOString(),
      },
      after: session(1, at(8, 2, 0, 13), at(11, 37, 0, 13)),
      clock: { value: "–", label: "no sessions today" },
      says: ["Session moved to Wed 13 Jan."],
    },
    {
      name: "the day of the start, with the end still today",
      before: clocked,
      title,
      first: filledIn,
      filled: { startDay: "Wed 13 Jan", endDay: "Thu 14 Jan" },
      sent: { startedAt: at(8, 2, 0, 13).toISOString() },
      after: session(1, at(8, 2, 0, 13), at(11, 37, 20)),
      row: {
        title: "Wed 13 Jan, 08:02 to 11:37",
        detail: "11h 37m of it today",
        after: [lengthOf("27h 35m"), menuOf("Wed 13 Jan, 08:02 to 11:37")],
      },
      clock: { value: "11h 37m", label: "worked today, in 1 session" },
      says: [],
    },
  ])("sends and shows what was changed: $name", async (row) => {
    const { user, server, patches } = await openEditSession([row.before], row.title);
    expect(shown()).toEqual(row.first);
    server.answers[`PATCH ${path}/1`] = () => {
      server.answers[path] = row.row ? [row.after] : [];
      return row.after;
    };

    await fill(user, row.filled);
    await user.click(named("Save session"));

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches()).toEqual([[`${path}/1`, row.sent]]);
    expect(sessionsCard().rows).toEqual(row.row ? [row.row] : []);
    expect(clock()).toMatchObject(row.clock);
    await waitFor(() => expect(toasts()).toEqual(row.says));
  });

  it.each<{ name: string; before: WorkSession; title: string; change: Filled; back: Filled }>([
    {
      name: "a time",
      before: clocked,
      title,
      change: { endTime: "11:27" },
      back: { endTime: "11:37" },
    },
    {
      // The two days are the same in between, and the end day must not go along from there.
      name: "the start day of one that ended the day after",
      before: session(1, at(22, 10, 50, 13), at(1, 30, 20)),
      title: "Wed 13 Jan, 22:10 to 01:30",
      change: { startDay: "Thu 14 Jan" },
      back: { startDay: "Wed 13 Jan" },
    },
  ])("sends nothing when $name was changed and put back", async (row) => {
    const { user, patches } = await openEditSession([row.before], row.title);
    const first = shown();

    await fill(user, row.change);
    await fill(user, row.back);
    expect(shown()).toEqual(first);
    await user.click(named("Save session"));

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches()).toEqual([]);
  });

  it("checks a new end against the seconds of a start that was left alone", async () => {
    const { user, dialog, patches } = await openEditSession([clocked], title);

    await fill(user, { endTime: "08:02" });
    await user.click(named("Save session"));

    await within(dialog).findByText("A session can't end before it starts.");
    expect(patches()).toEqual([]);
  });

  it("keeps what was typed when the server refuses, and starts afresh when opened again", async () => {
    const refusal: ApiError = {
      error: "This session overlaps another one.",
      code: "session_overlap",
    };
    const { user, server, open, dialog } = await openEditSession([clocked, running], title);
    server.answers[`PATCH ${path}/1`] = Response.json(refusal, { status: 409 });
    await fill(user, { endTime: "13:30" });
    await user.click(named("Save session"));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(shown()).toEqual({ ...filledIn, endTime: "13:30" });

    await user.click(named("Cancel"));
    await waitFor(() => expect(editDialog()).toBeNull());
    await open();
    expect(shown()).toEqual(filledIn);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends the saved time again after a save with no answer, which may have changed it", async () => {
    const { user, server, patches } = await openEditSession([clocked], title);
    server.answers[`PATCH ${path}/1`] = new TypeError("Failed to fetch");
    await fill(user, { endTime: "11:27" });
    await user.click(named("Save session"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(named("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Edit session" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this change may already be saved. You can save it again.",
    );
    expect(shown()).toEqual({ ...filledIn, endTime: "11:27" });

    server.answers[`PATCH ${path}/1`] = clocked;
    await fill(user, { endTime: "11:37" });
    await user.click(named("Save session"));

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches().map(([, body]) => body)).toEqual([
      { endedAt: at(11, 27).toISOString() },
      { endedAt: clocked.endedAt },
    ]);
  });
});

/** Picks "Delete session" in the menu of the row with this title, and gives the question. */
async function askToDelete(user: User, title: string) {
  await pick(user, title, "Delete session");
  return screen.findByRole("alertdialog", { name: "Delete this session?" });
}

describe("deleting a session", () => {
  it.each([
    {
      name: "a finished one",
      title: "08:02 to 11:37",
      id: 1,
      asks: "08:02 to 11:37 will be deleted.",
      left: [running],
      rows: ["13:05 to now"],
      shows: { label: "this session · 1h 37m today", buttons: ["Clock out"] },
    },
    {
      name: "the running one",
      title: "13:05 to now",
      id: 2,
      asks: "13:05 to now will be deleted. You will then no longer be clocked in.",
      left: [morning],
      rows: ["08:02 to 11:37"],
      shows: { label: "worked today, in 1 session", value: "3h 35m", buttons: ["Clock in"] },
    },
  ])("asks first, and then takes it from the list and the total: $name", async (row) => {
    const { server } = await openWork([morning, running]);
    const user = userEvent.setup();
    const writes = () =>
      server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.answers[`DELETE ${path}/${row.id}`] = async () => {
      await held;
      server.answers[path] = row.left;
      return 204;
    };

    const question = await askToDelete(user, row.title);
    expect(question.querySelector('[data-slot="confirmation-text"]')?.textContent).toBe(row.asks);
    await user.click(named("Cancel"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(writes()).toEqual([]);

    await askToDelete(user, row.title);
    await user.click(named("Delete session"));
    // A clock out now could end the session that is going.
    await waitFor(() => expect(button().disabled).toBe(true));
    release();

    await waitFor(() => expect(sessionsCard().rows.map(({ title }) => title)).toEqual(row.rows));
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(clock()).toMatchObject(row.shows);
    expect(writes()).toEqual([`DELETE ${path}/${row.id}`]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    {
      how: "the server refuses",
      answer: Response.json(
        {
          error: "There is no work session with that number.",
          code: "not_found",
        } satisfies ApiError,
        { status: 404 },
      ),
      says: "There is no work session with that number.",
    },
    {
      how: "the server doesn't answer",
      answer: new TypeError("Failed to fetch"),
      says: "The server didn't answer when you deleted the session. The list shows whether it was saved.",
    },
  ])("says why under the header until the next write, when $how", async ({ answer, says }) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWork([morning, running]);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    server.answers[`DELETE ${path}/1`] = answer;

    await askToDelete(user, "08:02 to 11:37");
    await user.click(named("Delete session"));
    if (answer instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await user.click(named("Try again"));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(says);
    const header = document.querySelector('[data-slot="page-header"]');
    expect(header?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(clockCard())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    // Read once as it was, and then with a clock out on another device.
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    server.answers[path] = [morning, session(2, at(13, 5), at(14, 41))];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(clock().status).toBe("Clocked out at 14:41");
    expect(screen.getByRole("alert").textContent).toBe(says);

    server.answers[`POST ${path}/clock-in`] = () => new Promise(() => {});
    await user.click(button());
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
