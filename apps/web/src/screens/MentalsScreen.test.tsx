import type { ApiError, NamedContributor, StressRatingWithContributors } from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { snapshotQueries } from "../api/snapshots.ts";
import { type Answer, renderApp } from "../test/renderApp.tsx";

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

async function openMentals(
  ratings: StressRatingWithContributors[] = [],
  now: Date | (() => Date) = at(14, 42),
  contributors: Answer = [work, training, sleep],
) {
  const answers = { [path]: ratings, [contributorsPath]: contributors };
  const app = renderApp({ path: "/mentals", now, answers });
  await screen.findByRole("heading", { level: 1, name: "Mentals" });
  return app;
}

const ADDING = "What is adding to it";
const RELIEVING = "What is relieving it";
type Side = typeof ADDING | typeof RELIEVING;

const levelGroup = () =>
  screen.getByRole("group", { name: "Stress right now, from 1 (lowest) to 5 (highest)" });
const levels = () => within(levelGroup()).getAllByRole<HTMLButtonElement>("button");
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

const levelButton = (level: number) => screen.getByRole("button", { name: `Stress ${level} of 5` });
const noteField = () =>
  screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Note (optional)" });
const saveButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save check-in" });

/** What the form holds: the pressed levels, the note, and whether it can be saved. */
const form = () => ({
  pressed: levels()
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
    const { server } = await openMentals([], at(14, 42), 500);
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
