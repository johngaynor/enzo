import {
  type ApiError,
  type Day,
  type NamedContributor,
  periodOf,
  type StressRatingWithContributors,
  type StressWeek,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { snapshotQueries } from "../api/snapshots.ts";
import { type Answer, type Answers, renderApp } from "../test/renderApp.tsx";

afterEach(() => {
  vi.useRealTimers();
});

const path = "/api/stress-ratings";
const contributorsPath = "/api/stress-contributors";

/** A time on Thu 14 Jan, or on another day of that month. */
const at = (hours: number, minutes: number, date = 14) => new Date(2027, 0, date, hours, minutes);

/** A made-up check-in, with only a level unless more is given. */
const checkIn = (
  id: number,
  ratedAt: Date,
  level: number,
  more: Partial<StressRatingWithContributors> = {},
): StressRatingWithContributors => ({
  id,
  level,
  ratedAt: ratedAt.toISOString(),
  note: null,
  adding: [],
  relieving: [],
  ...more,
});

const work = { id: 1, name: "Work" };
const training = { id: 2, name: "Training" };
const sleep = { id: 3, name: "Sleep" };

/** How a made-up week went. One with no `levels` has no check-ins. */
type WeekFacts = {
  count: number;
  levels?: [lowest: number, highest: number];
  contributors?: StressWeek["contributors"];
};

const noCheckIns: WeekFacts = { count: 0 };

/** The Monday of the week of 14 Jan, and those of the three weeks before it, newest first. */
const thisMonday = "2027-01-11";
const pastMondays = ["2027-01-04", "2026-12-28", "2026-12-21"] as const;

/** What the server says of the week from this Monday. */
function weekOf({ count, levels, contributors = [] }: WeekFacts, monday: Day): StressWeek {
  const { firstDay, lastDay } = periodOf("weekly", monday);
  const [lowest, highest] = levels ?? [null, null];
  return { firstDay, lastDay, count, lowest, highest, contributors };
}

const weekPathOf = (monday: Day) => `${path}/week/${monday}`;
const weekPath = weekPathOf(thisMonday);

/** The server's answers for this week and for the past ones, which have no check-ins when left out. */
const weekAnswers = (week = noCheckIns, past: WeekFacts[] = []): Answers => ({
  [weekPath]: weekOf(week, thisMonday),
  ...Object.fromEntries(
    pastMondays.map((monday, index) => [
      weekPathOf(monday),
      weekOf(past[index] ?? noCheckIns, monday),
    ]),
  ),
});

async function openMentals(
  ratings: StressRatingWithContributors[] = [],
  now: Date | (() => Date) = at(14, 42),
  weeks: Answers = weekAnswers(),
  contributors: Answer = [work, training, sleep],
) {
  const answers = { [path]: ratings, [contributorsPath]: contributors, ...weeks };
  const app = renderApp({ path: "/mentals", now, answers });
  await screen.findByRole("heading", { level: 1, name: "Mentals" });
  return app;
}

const ADDING = "What is adding to it";
const RELIEVING = "What is relieving it";
type Side = typeof ADDING | typeof RELIEVING;

/** The five levels, which the form asks for right now, and a check-in's dialog at its time. */
const levelGroup = (when = "right now") =>
  screen.getByRole("group", { name: `Stress ${when}, from 1 (lowest) to 5 (highest)` });
const levels = (when?: string) =>
  within(levelGroup(when)).getAllByRole<HTMLButtonElement>("button");
const picker = (side: Side) => screen.getByRole("group", { name: side });
const choice = (side: Side, name: string) => within(picker(side)).getByRole("button", { name });

/** What a picker shows: its names, and which of them are pressed and which can't be pressed. */
function choices(side: Side) {
  const buttons = within(picker(side)).getAllByRole<HTMLButtonElement>("button");
  const namesOf = (some: HTMLButtonElement[]) => some.map(({ textContent }) => textContent);
  return {
    names: namesOf(buttons),
    pressed: namesOf(buttons.filter((button) => button.getAttribute("aria-pressed") === "true")),
    unavailable: namesOf(buttons.filter(({ disabled }) => disabled)),
  };
}

const cardHeading = (name: string) => screen.queryByRole("heading", { level: 2, name });

/** The card with this title, once it has its answer. */
async function findCard(name: string): Promise<HTMLElement> {
  const card = (await screen.findByRole("heading", { level: 2, name })).closest("section");
  if (!card) {
    throw new Error("no card around the heading");
  }
  return card;
}

const levelButton = (level: number) => screen.getByRole("button", { name: `Stress ${level} of 5` });
const noteField = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Note (optional)" });
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save check-in" });

/** What the form holds: the pressed levels, the note, and whether it can be saved. */
const form = (when?: string) => ({
  pressed: levels(when)
    .filter((button) => button.getAttribute("aria-pressed") === "true")
    .map(({ textContent }) => textContent),
  note: noteField().value,
  canSave: !saveButton().disabled,
});

/** What the card of today's check-ins says: its caption, and its rows or the sentence in their place. */
function checkInsCard() {
  const heading = screen.getByRole("heading", { level: 2, name: "Today's check-ins" });
  const card = heading.closest("section") ?? heading;
  const textIn = (part: Element, slot: string) =>
    part.querySelector(`[data-slot="${slot}"]`)?.textContent ?? null;
  return {
    caption: textIn(card, "card-caption"),
    empty: textIn(card, "empty-state"),
    rows: [...card.querySelectorAll<HTMLElement>('[data-slot="level-row"]')].map((row) => ({
      time: textIn(row, "level-row-time"),
      meter: within(row).getByRole("img").getAttribute("aria-label"),
      number: textIn(row, "level-row-number"),
      lines: [...row.querySelectorAll('[data-slot="level-row-lines"] > *')].map(
        ({ textContent }) => textContent,
      ),
    })),
  };
}

describe("today's check-ins", () => {
  it("lists each with its time, its level, and a line only for what it has", async () => {
    const { server } = await openMentals([
      checkIn(3, at(14, 20), 3, {
        adding: [work, sleep],
        relieving: [training],
        note: "The run at lunch helped.",
      }),
      checkIn(2, at(11, 30), 4, { note: "Two calls ran over" }),
      checkIn(1, at(7, 5), 2),
    ]);

    expect(screen.getByText("Thu 14 Jan")).toBeTruthy();
    expect(checkInsCard()).toEqual({
      caption: "3 check-ins",
      empty: null,
      rows: [
        {
          time: "14:20",
          meter: "Stress 3 of 5",
          number: "3",
          lines: ["Adding: Work, Sleep", "Relieving: Training", "The run at lunch helped."],
        },
        { time: "11:30", meter: "Stress 4 of 5", number: "4", lines: ["Two calls ran over"] },
        { time: "07:05", meter: "Stress 2 of 5", number: "2", lines: [] },
      ],
    });
    expect(server.requests.find((request) => request.path === path)?.search).toBe(
      "?day=2027-01-14",
    );
  });

  it("counts one check-in as one", async () => {
    await openMentals([checkIn(1, at(7, 5), 2)]);
    expect(checkInsCard().caption).toBe("1 check-in");
  });

  it("says so when there are none", async () => {
    await openMentals();
    expect(checkInsCard()).toEqual({ caption: null, empty: "No check-ins today.", rows: [] });
  });

  it("turns to the new day within 10 seconds of midnight, and keeps what was entered", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let now = at(23, 59);
    const { server } = await openMentals([checkIn(1, at(7, 5), 2)], () => now);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(levelButton(4));

    now = at(0, 0, 15);
    server.answers[path] = [checkIn(2, now, 5)];
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(screen.getByText("Fri 15 Jan")).toBeTruthy();
    expect(checkInsCard().rows.map(({ time }) => time)).toEqual(["00:00"]);
    expect(form().pressed).toEqual(["4"]);
  });

  it.each([
    { how: "fails", answer: 500, says: "The server answered 500" },
    { how: "gets no answer", answer: new TypeError("Failed to fetch"), says: null },
  ])("keeps what was entered when the first read of a new day $how", async (row) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let now = at(23, 59);
    const { server } = await openMentals([checkIn(1, at(7, 5), 2)], () => now);
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await user.click(levelButton(4));
    await user.type(noteField(), "Two calls");

    now = at(0, 0, 15);
    server.answers[path] = row.answer;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    if (row.says) {
      expect(checkInsCard()).toEqual({ caption: null, empty: row.says, rows: [] });
    } else {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    }

    server.answers[path] = [checkIn(2, now, 5)];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(checkInsCard().rows.map(({ time }) => time)).toEqual(["00:00"]);
    expect(form()).toEqual({ pressed: ["4"], note: "Two calls", canSave: true });
  });
});

describe("the weeks", () => {
  it.each([
    {
      name: "with the contributors it named, in the server's order",
      week: {
        count: 10,
        levels: [2, 4],
        contributors: [
          { ...work, adding: 6, relieving: 1 },
          { ...training, adding: 0, relieving: 5 },
          { ...sleep, adding: 3, relieving: 0 },
        ],
      },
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
      name: "that named no contributor",
      week: { count: 3, levels: [1, 5] },
      says: ["3 check-ins", "levels from 1 to 5"],
    },
    {
      name: "of one check-in",
      week: { count: 1, levels: [3, 3] },
      says: ["1 check-in", "level 3"],
    },
    {
      name: "of several check-ins at one level",
      week: { count: 4, levels: [3, 3] },
      says: ["4 check-ins", "level 3"],
    },
    { name: "with none", week: noCheckIns, says: ["–", "no check-ins this week"] },
  ] satisfies { name: string; week: WeekFacts; says: string[] }[])(
    "shows this week $name",
    async ({ week, says }) => {
      await openMentals([], undefined, weekAnswers(week));
      const card = await findCard("This week");
      // All of it, so that there are no other words.
      expect(card.textContent).toBe(["This week", "11 to 17 Jan", ...says].join(""));
    },
  );

  it.each([
    {
      name: "with no contributor named",
      past: [
        { count: 14, levels: [1, 5], contributors: [{ ...work, adding: 8, relieving: 0 }] },
        { count: 6, levels: [1, 3], contributors: [{ ...sleep, adding: 0, relieving: 4 }] },
        { count: 9, levels: [2, 4] },
      ],
      amounts: [
        "14 check-ins, levels 1 to 5",
        "6 check-ins, levels 1 to 3",
        "9 check-ins, levels 2 to 4",
      ],
    },
    {
      name: "with one check-in, one level or none",
      past: [{ count: 1, levels: [3, 3] }, { count: 4, levels: [3, 3] }, noCheckIns],
      amounts: ["1 check-in, level 3", "4 check-ins, level 3", "–"],
    },
  ] satisfies { name: string; past: WeekFacts[]; amounts: string[] }[])(
    "shows the past three weeks $name",
    async ({ past, amounts }) => {
      await openMentals([], undefined, weekAnswers(undefined, past));
      const card = await findCard("Past weeks");
      const names = ["4 to 10 Jan", "28 Dec 2026 to 3 Jan", "21 to 27 Dec 2026"];
      const rows = names.flatMap((name, index) => [name, amounts[index]]);
      // All of it, so that there are no other words.
      expect(card.textContent).toBe(["Past weeks", ...rows].join(""));
    },
  );

  it("stand at the side, after the form and the check-ins, also on the phone", async () => {
    await openMentals();
    const week = await findCard("This week");
    const past = await findCard("Past weeks");

    expect(past.previousElementSibling).toBe(week);
    const side = week.closest("aside");
    const main = side?.previousElementSibling;
    expect(main?.contains(cardHeading("Check in"))).toBe(true);
    expect(main?.contains(cardHeading("Today's check-ins"))).toBe(true);
    expect(side?.classList.contains("flex")).toBe(true);
    expect(side?.classList.contains("hidden")).toBe(false);
  });

  it("counts a check-in saved on another device within 10 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openMentals();
    expect((await findCard("This week")).textContent).toContain("no check-ins this week");

    server.answers[weekPath] = weekOf({ count: 1, levels: [4, 4] }, thisMonday);
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect((await findCard("This week")).textContent).toContain("1 check-inlevel 4");
  });

  const weekCards = [
    { title: "This week", other: "Past weeks", answeredBy: weekPath },
    { title: "Past weeks", other: "This week", answeredBy: weekPathOf(pastMondays[1]) },
  ];

  it.each(weekCards)("leave out only $title while that loads", async (row) => {
    const never = () => new Promise(() => {});
    await openMentals([checkIn(1, at(7, 5), 2)], undefined, {
      ...weekAnswers(),
      [row.answeredBy]: never,
    });

    await findCard(row.other);
    expect(checkInsCard().rows).toHaveLength(1);
    expect(cardHeading("Check in")).not.toBeNull();
    expect(cardHeading(row.title)).toBeNull();
  });

  it.each(weekCards)("leave out only $title when it can't be read again", async (row) => {
    const { server, queryClient } = await openMentals([checkIn(1, at(7, 5), 2)]);
    await findCard(row.title);
    await userEvent.click(levelButton(4));

    server.answers[row.answeredBy] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(cardHeading(row.title)).toBeNull());
    expect(cardHeading(row.other)).not.toBeNull();
    expect(checkInsCard().rows).toHaveLength(1);
    expect(form().pressed).toEqual(["4"]);
  });
});

describe("the check-in form", () => {
  it("can be saved only once a level is pressed", async () => {
    await openMentals();
    expect(form()).toEqual({ pressed: [], note: "", canSave: false });

    await userEvent.type(noteField(), "A quiet day");
    expect(form()).toEqual({ pressed: [], note: "A quiet day", canSave: false });

    await userEvent.click(levelButton(1));
    expect(form()).toEqual({ pressed: ["1"], note: "A quiet day", canSave: true });
  });

  it("asks for both sides between the level and the note, with the contributors on the list", async () => {
    await openMentals();

    const names = ["Work", "Training", "Sleep"];
    expect(choices(ADDING)).toEqual({ names, pressed: [], unavailable: [] });
    expect(choices(RELIEVING)).toEqual({ names, pressed: [], unavailable: [] });
    const inOrder = [levelGroup(), picker(ADDING), picker(RELIEVING), noteField()];
    for (const [index, field] of inOrder.slice(1).entries()) {
      expect(inOrder[index]?.compareDocumentPosition(field)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    }
  });

  it.each([
    { side: ADDING, other: RELIEVING } as const,
    { side: RELIEVING, other: ADDING } as const,
  ])("keeps one pressed under $side off $other until pressed again", async ({ side, other }) => {
    await openMentals();

    await userEvent.click(choice(side, "Work"));
    expect(choices(side)).toMatchObject({ pressed: ["Work"], unavailable: [] });
    expect(choices(other)).toMatchObject({ pressed: [], unavailable: ["Work"] });

    await userEvent.click(choice(side, "Work"));
    expect(choices(side)).toMatchObject({ pressed: [], unavailable: [] });
    expect(choices(other)).toMatchObject({ pressed: [], unavailable: [] });
  });

  it("leaves the pickers out when the contributors can't be read, and still saves a level", async () => {
    const { server } = await openMentals([], undefined, undefined, 500);
    expect(form()).toEqual({ pressed: [], note: "", canSave: false });
    expect(screen.queryByRole("group", { name: ADDING })).toBeNull();
    expect(screen.queryByRole("group", { name: RELIEVING })).toBeNull();

    server.answers[`POST ${path}`] = checkIn(1, at(14, 42), 4);
    await userEvent.click(levelButton(4));
    await userEvent.click(saveButton());

    await waitFor(() => expect(form()).toEqual({ pressed: [], note: "", canSave: false }));
    expect(server.requests.find(({ method }) => method === "POST")?.body).toEqual({
      level: 4,
      note: "",
      adding: [],
      relieving: [],
    });
  });

  it.each([
    { what: "a level alone", typed: "", note: null, adding: [], relieving: [], lines: [] },
    {
      what: "a level with a note",
      typed: "Two calls ran over",
      note: "Two calls ran over",
      adding: [],
      relieving: [],
      lines: ["Two calls ran over"],
    },
    {
      what: "a level with a contributor on each side and a note",
      typed: "Two calls ran over",
      note: "Two calls ran over",
      adding: [work],
      relieving: [training],
      lines: ["Adding: Work", "Relieving: Training", "Two calls ran over"],
    },
  ])("saves $what, with the form off meanwhile and empty afterwards", async (row) => {
    const { server } = await openMentals([checkIn(1, at(7, 5), 2)]);
    const { note, adding, relieving } = row;
    const saved = checkIn(2, at(14, 42), 4, { note, adding, relieving });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.answers[`POST ${path}`] = async () => {
      await held;
      server.answers[path] = [saved, checkIn(1, at(7, 5), 2)];
      server.answers[weekPath] = weekOf({ count: 2, levels: [2, 4] }, thisMonday);
      return Response.json(saved, { status: 201 });
    };

    await userEvent.click(levelButton(4));
    for (const { name } of adding) {
      await userEvent.click(choice(ADDING, name));
    }
    for (const { name } of relieving) {
      await userEvent.click(choice(RELIEVING, name));
    }
    if (row.typed) {
      await userEvent.type(noteField(), row.typed);
    }
    await userEvent.click(saveButton());

    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(levels().map(({ disabled }) => disabled)).toEqual([true, true, true, true, true]);
    expect(noteField().disabled).toBe(true);
    expect(form()).toMatchObject({ pressed: ["4"], note: row.typed });
    const names = ["Work", "Training", "Sleep"];
    const pressed = (side: NamedContributor[]) => side.map(({ name }) => name);
    expect(choices(ADDING)).toEqual({ names, pressed: pressed(adding), unavailable: names });
    expect(choices(RELIEVING)).toEqual({ names, pressed: pressed(relieving), unavailable: names });
    release();

    await waitFor(() => expect(form()).toEqual({ pressed: [], note: "", canSave: false }));
    expect(noteField().disabled).toBe(false);
    expect(choices(ADDING)).toEqual({ names, pressed: [], unavailable: [] });
    expect(choices(RELIEVING)).toEqual({ names, pressed: [], unavailable: [] });
    expect(checkInsCard()).toMatchObject({
      caption: "2 check-ins",
      rows: [{ time: "14:42", number: "4", lines: row.lines }, { time: "07:05" }],
    });
    expect((await findCard("This week")).textContent).toContain("2 check-inslevels from 2 to 4");
    // The server takes an empty note for none.
    const ids = (side: NamedContributor[]) => side.map(({ id }) => id);
    const body = { level: 4, note: row.typed, adding: ids(adding), relieving: ids(relieving) };
    expect(server.requests.filter(({ method }) => method !== "GET")).toEqual([
      { method: "POST", path, search: "", body },
    ]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    {
      how: "the server refuses",
      answer: Response.json(
        { error: "The level can't be saved.", code: "invalid_input" } satisfies ApiError,
        { status: 400 },
      ),
      says: "The level can't be saved.",
    },
    {
      how: "the server doesn't answer",
      answer: new TypeError("Failed to fetch"),
      says: "The server didn't answer, so this check-in may already be saved. Check the list before you save it again.",
    },
  ])("keeps what was entered and says why until the next save, when $how", async (row) => {
    const { server } = await openMentals();
    server.answers[`POST ${path}`] = row.answer;
    await userEvent.click(levelButton(4));
    await userEvent.click(choice(ADDING, "Work"));
    await userEvent.click(choice(RELIEVING, "Training"));
    await userEvent.type(noteField(), "Two calls ran over");
    await userEvent.click(saveButton());
    if (row.answer instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    expect(noteField().compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(saveButton())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() =>
      expect(form()).toEqual({ pressed: ["4"], note: "Two calls ran over", canSave: true }),
    );
    expect(choices(ADDING)).toMatchObject({ pressed: ["Work"], unavailable: ["Training"] });
    expect(choices(RELIEVING)).toMatchObject({ pressed: ["Training"], unavailable: ["Work"] });

    server.answers[`POST ${path}`] = () => new Promise(() => {});
    await userEvent.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("reads the contributors again when a removed one is refused, and then saves without it", async () => {
    const { server } = await openMentals();
    await userEvent.click(levelButton(4));
    await userEvent.click(choice(ADDING, "Work"));
    await userEvent.click(choice(RELIEVING, "Training"));

    // On another device, Work was removed and Training was renamed.
    server.answers[contributorsPath] = [{ ...training, name: "Running" }, sleep];
    const refusal: ApiError = {
      error: "That contributor was removed. Add it again to use it.",
      code: "contributor_removed",
    };
    server.answers[`POST ${path}`] = Response.json(refusal, { status: 409 });
    await userEvent.click(saveButton());

    expect((await screen.findByRole("alert")).textContent).toBe(refusal.error);
    const names = ["Running", "Sleep"];
    await waitFor(() =>
      expect(choices(ADDING)).toEqual({ names, pressed: [], unavailable: ["Running"] }),
    );
    expect(choices(RELIEVING)).toEqual({ names, pressed: ["Running"], unavailable: [] });

    server.answers[`POST ${path}`] = checkIn(1, at(14, 42), 4);
    await userEvent.click(saveButton());
    await waitFor(() => expect(form().pressed).toEqual([]));
    expect(server.requests.findLast(({ method }) => method === "POST")?.body).toEqual({
      level: 4,
      note: "",
      adding: [],
      relieving: [training.id],
    });
  });

  it("has the open week's snapshot read again, and leaves a frozen one", async () => {
    const { server, queryClient } = await openMentals();
    const week = (firstDay: string) => [
      ...snapshotQueries.period({ kind: "weekly", firstDay }).queryKey,
    ];
    queryClient.setQueryData(week("2027-01-11"), { isFrozen: false });
    queryClient.setQueryData(week("2027-01-04"), { isFrozen: true });
    server.answers[`POST ${path}`] = checkIn(1, at(14, 42), 3);

    await userEvent.click(levelButton(3));
    await userEvent.click(saveButton());

    await waitFor(() => expect(form().pressed).toEqual([]));
    expect(queryClient.getQueryState(week("2027-01-11"))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(week("2027-01-04"))?.isInvalidated).toBe(false);
  });
});

type User = ReturnType<typeof userEvent.setup>;

const button = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });

/** Opens the menu of the check-in at this time, and gives the names of its items. */
async function openMenu(user: User, time: string) {
  await user.click(button(`Open the menu for the check-in at ${time}`));
  const items = await screen.findAllByRole("menuitem");
  return items.map(({ textContent }) => textContent);
}

async function pick(user: User, time: string, item: "Edit check-in" | "Delete check-in") {
  await openMenu(user, time);
  await user.click(screen.getByRole("menuitem", { name: item }));
}

const afternoon = checkIn(2, at(14, 20), 3, {
  adding: [work],
  relieving: [training],
  note: "The run at lunch helped.",
});
const early = checkIn(1, at(7, 5), 2);

const rowTimes = () => checkInsCard().rows.map(({ time }) => time);

it("gives each check-in a menu, named after its time, to edit or delete it", async () => {
  await openMentals([afternoon, early]);
  const user = userEvent.setup();

  for (const time of ["14:20", "07:05"]) {
    expect(await openMenu(user, time)).toEqual(["Edit check-in", "Delete check-in"]);
    await user.keyboard("{Escape}");
    await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
  }
});

const editDialog = () => screen.queryByRole("dialog", { name: "Edit check-in" });

/** Opens Mentals with a check-in made at 14:20 and an earlier one, and then the dialog that edits the first. */
async function openEdit(rating = afternoon, contributors?: Answer) {
  const app = await openMentals([rating, early], undefined, undefined, contributors);
  const user = userEvent.setup();
  const open = async () => {
    await pick(user, "14:20", "Edit check-in");
    return screen.findByRole("dialog", { name: "Edit check-in" });
  };
  const patches = () =>
    app.server.requests
      .filter(({ method }) => method === "PATCH")
      .map(({ path, body }) => [path, body]);
  return { ...app, user, open, dialog: await open(), patches };
}

describe("editing a check-in", () => {
  const AT = "at 14:20";
  const patchPath = `${path}/2`;
  const names = ["Work", "Training", "Sleep"];
  const filledIn = { pressed: ["3"], note: "The run at lunch helped.", canSave: true };

  it.each<{
    name: string;
    change: (user: User) => Promise<void>;
    sent: object;
    after: Partial<StressRatingWithContributors>;
    row: { number: string; lines: string[] };
  }>([
    {
      name: "only the level",
      change: (user) => user.click(levelButton(5)),
      sent: { level: 5 },
      after: { level: 5 },
      row: {
        number: "5",
        lines: ["Adding: Work", "Relieving: Training", "The run at lunch helped."],
      },
    },
    {
      name: "a contributor moved to the other side",
      change: async (user) => {
        await user.click(choice(ADDING, "Work"));
        await user.click(choice(RELIEVING, "Work"));
      },
      sent: { adding: [], relieving: [work.id, training.id] },
      after: { adding: [], relieving: [work, training] },
      row: { number: "3", lines: ["Relieving: Work, Training", "The run at lunch helped."] },
    },
    {
      name: "the note taken away",
      change: (user) => user.clear(noteField()),
      sent: { note: "" },
      after: { note: null },
      row: { number: "3", lines: ["Adding: Work", "Relieving: Training"] },
    },
  ])("is filled in, and sends and shows what was changed: $name", async (row) => {
    const { user, server, patches } = await openEdit();
    expect(form(AT)).toEqual(filledIn);
    expect(choices(ADDING)).toEqual({ names, pressed: ["Work"], unavailable: ["Training"] });
    expect(choices(RELIEVING)).toEqual({ names, pressed: ["Training"], unavailable: ["Work"] });
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.answers[`PATCH ${patchPath}`] = async () => {
      await held;
      const after = { ...afternoon, ...row.after };
      server.answers[path] = [after, early];
      server.answers[weekPath] = weekOf({ count: 2, levels: [2, after.level] }, thisMonday);
      return after;
    };

    await row.change(user);
    await user.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(button("Cancel").disabled).toBe(true);
    await user.keyboard("{Escape}");
    expect(editDialog()).not.toBeNull();
    release();

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches()).toEqual([[patchPath, row.sent]]);
    expect(checkInsCard().rows).toMatchObject([{ time: "14:20", ...row.row }, { time: "07:05" }]);
    expect((await findCard("This week")).textContent).toContain(
      `2 check-inslevels from 2 to ${row.row.number}`,
    );
  });

  it("sends nothing when all that was changed was put back", async () => {
    const { user, patches } = await openEdit();

    await user.click(levelButton(5));
    await user.click(levelButton(3));
    await user.click(choice(ADDING, "Work"));
    await user.click(choice(ADDING, "Work"));
    await user.type(noteField(), " ");
    await user.click(saveButton());

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches()).toEqual([]);
  });

  it("keeps what was entered when the server refuses, and starts afresh when opened again", async () => {
    const { user, server, open, dialog } = await openEdit();
    const refusal: ApiError = {
      error: "A contributor can't be on both sides of a rating",
      code: "contributor_on_both_sides",
    };
    server.answers[`PATCH ${patchPath}`] = Response.json(refusal, { status: 409 });
    await user.click(levelButton(5));
    await user.click(choice(ADDING, "Sleep"));
    await user.click(saveButton());

    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    await waitFor(() => expect(form(AT)).toEqual({ ...filledIn, pressed: ["5"] }));
    expect(choices(ADDING).pressed).toEqual(["Work", "Sleep"]);

    await user.click(button("Cancel"));
    await waitFor(() => expect(editDialog()).toBeNull());
    await open();
    expect(form(AT)).toEqual(filledIn);
    expect(choices(ADDING).pressed).toEqual(["Work"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends the saved level again after a save with no answer, which may have changed it", async () => {
    const { user, server, patches } = await openEdit();
    server.answers[`PATCH ${patchPath}`] = new TypeError("Failed to fetch");
    await user.click(levelButton(5));
    await user.click(saveButton());

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(button("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Edit check-in" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this change may already be saved. You can save it again.",
    );
    expect(form(AT).pressed).toEqual(["5"]);

    server.answers[`PATCH ${patchPath}`] = afternoon;
    await user.click(levelButton(3));
    await user.click(saveButton());

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches().map(([, body]) => body)).toEqual([{ level: 5 }, { level: 3 }]);
  });

  const commute = { id: 9, name: "Commute" };
  const withRemoved = { ...afternoon, adding: [commute] };

  it.each<{ name: string; change: (user: User) => Promise<void>; sent: object }>([
    { name: "the level", change: (user) => user.click(levelButton(5)), sent: { level: 5 } },
    {
      name: "its side",
      change: (user) => user.click(choice(ADDING, "Sleep")),
      sent: { adding: [sleep.id, commute.id] },
    },
  ])("keeps a contributor that left the list when $name is changed", async ({ change, sent }) => {
    const { user, server, patches } = await openEdit(withRemoved);
    expect(choices(ADDING)).toEqual({
      names: [...names, "Commute"],
      pressed: ["Commute"],
      unavailable: ["Training"],
    });
    server.answers[`PATCH ${patchPath}`] = withRemoved;

    await change(user);
    await user.click(saveButton());

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches()).toEqual([[patchPath, sent]]);
  });

  it("leaves the pickers out when the contributors can't be read, and sends neither side", async () => {
    const { user, server, patches } = await openEdit(withRemoved, 500);
    expect(form(AT)).toEqual(filledIn);
    expect(screen.queryByRole("group", { name: ADDING })).toBeNull();
    expect(screen.queryByRole("group", { name: RELIEVING })).toBeNull();
    server.answers[`PATCH ${patchPath}`] = withRemoved;

    await user.click(levelButton(5));
    await user.click(saveButton());

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(patches()).toEqual([[patchPath, { level: 5 }]]);
  });
});

/** Picks "Delete check-in" in the menu of the check-in at 14:20, and gives the question. */
async function askToDelete(user: User) {
  await pick(user, "14:20", "Delete check-in");
  return screen.findByRole("alertdialog", { name: "Delete this check-in?" });
}

describe("deleting a check-in", () => {
  it("asks first, and then takes away only that row", async () => {
    const { server } = await openMentals([afternoon, early]);
    const user = userEvent.setup();
    const writes = () =>
      server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`);
    server.answers[`DELETE ${path}/2`] = () => {
      server.answers[path] = [early];
      return 204;
    };

    const question = await askToDelete(user);
    expect(question.querySelector('[data-slot="confirmation-text"]')?.textContent).toBe(
      "The check-in at 14:20, level 3, will be deleted.",
    );
    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(writes()).toEqual([]);
    expect(rowTimes()).toEqual(["14:20", "07:05"]);

    await askToDelete(user);
    await user.click(button("Delete check-in"));

    await waitFor(() => expect(rowTimes()).toEqual(["07:05"]));
    expect(writes()).toEqual([`DELETE ${path}/2`]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    {
      how: "the server refuses",
      answer: Response.json(
        { error: "There is no rating with that number.", code: "not_found" } satisfies ApiError,
        { status: 404 },
      ),
      says: "There is no rating with that number.",
    },
    {
      how: "the server doesn't answer",
      answer: new TypeError("Failed to fetch"),
      says: "The server didn't answer when you deleted the check-in. The list shows whether it was saved.",
    },
  ])("says why under the header until the next write, when $how", async ({ answer, says }) => {
    const { server } = await openMentals([afternoon, early]);
    const user = userEvent.setup();
    server.answers[`DELETE ${path}/2`] = answer;

    await askToDelete(user);
    await user.click(button("Delete check-in"));
    if (answer instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await user.click(button("Try again"));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(says);
    const header = document.querySelector('[data-slot="page-header"]');
    expect(header?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(levelGroup())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(rowTimes()).toEqual(["14:20", "07:05"]);

    server.answers[`POST ${path}`] = () => new Promise(() => {});
    await user.click(levelButton(4));
    await user.click(saveButton());
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });
});
