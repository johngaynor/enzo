import type { ApiError, StressRatingWithContributors } from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { snapshotQueries } from "../api/snapshots.ts";
import { renderApp } from "../test/renderApp.tsx";

afterEach(() => {
  vi.useRealTimers();
});

const path = "/api/stress-ratings";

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
) {
  const app = renderApp({ path: "/mentals", now, answers: { [path]: ratings } });
  await screen.findByRole("heading", { level: 1, name: "Mentals" });
  return app;
}

const levels = () =>
  within(
    screen.getByRole("group", { name: "Stress right now, from 1 (lowest) to 5 (highest)" }),
  ).getAllByRole<HTMLButtonElement>("button");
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

  it.each([
    { what: "a level alone", typed: "", note: null, lines: [] },
    {
      what: "a level with a note",
      typed: "Two calls ran over",
      note: "Two calls ran over",
      lines: ["Two calls ran over"],
    },
  ])("saves $what, with the form off meanwhile and empty afterwards", async (row) => {
    const { server } = await openMentals([checkIn(1, at(7, 5), 2)]);
    const saved = checkIn(2, at(14, 42), 4, { note: row.note });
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
    if (row.typed) {
      await userEvent.type(noteField(), row.typed);
    }
    await userEvent.click(saveButton());

    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(levels().map(({ disabled }) => disabled)).toEqual([true, true, true, true, true]);
    expect(noteField().disabled).toBe(true);
    expect(form()).toMatchObject({ pressed: ["4"], note: row.typed });
    release();

    await waitFor(() => expect(form()).toEqual({ pressed: [], note: "", canSave: false }));
    expect(noteField().disabled).toBe(false);
    expect(checkInsCard()).toMatchObject({
      caption: "2 check-ins",
      rows: [{ time: "14:42", number: "4", lines: row.lines }, { time: "07:05" }],
    });
    // The server takes an empty note for none.
    expect(server.requests.filter(({ method }) => method !== "GET")).toEqual([
      { method: "POST", path, search: "", body: { level: 4, note: row.typed } },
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

    server.answers[`POST ${path}`] = () => new Promise(() => {});
    await userEvent.click(saveButton());
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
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
