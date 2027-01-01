import { type DailySnapshot, type DailySnapshotContent, type Day, freezesAt } from "@enzo/shared";
import { act, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderApp, type StubRequest } from "../test/renderApp.tsx";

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
    expect(
      record.article.querySelectorAll(
        "a, button, input, select, textarea, [tabindex], [contenteditable]",
      ),
    ).toHaveLength(0);
    expect(server.requests.map((request) => request.path)).toEqual([pathOf("2027-01-12")]);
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
  ])("shows the current day so far at %s", async (path) => {
    const { server } = renderApp({
      path,
      now: new Date(2027, 2, 10, 9, 0),
      answers: { [pathOf("2027-03-10")]: snapshot("2027-03-10", false, march) },
    });

    const record = await readRecord();
    expect(titles()).toEqual(["Snapshots"]);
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
      new Set([pathOf("2027-03-10")]),
    );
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

  it("shows a day as frozen within a minute of noon, when it is left open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 2, 10, 11, 59);
    renderApp({
      path: "/snapshots?period=2027-03-09",
      now: () => clock,
      answers: {
        [pathOf("2027-03-09")]: () => snapshot("2027-03-09", clock >= freezesAt("2027-03-09")),
      },
    });
    expect((await readRecord()).mark).toBe("Not yet frozen. Freezes Wed 10 Mar, 12:00");

    clock = new Date(2027, 2, 10, 12, 0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await screen.findByText("Frozen Wed 10 Mar, 12:00");
    expect((await readRecord()).article.classList).toContain("bg-surface-frozen");
  });

  it("asks again for a current day that the server's clock hadn't reached yet", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = renderApp({ path: "/snapshots", now: () => new Date(2027, 2, 10, 0, 0) });
    await screen.findByText("No snapshot of Wed 10 Mar.");

    server.answers[pathOf("2027-03-10")] = snapshot("2027-03-10", false, march);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    await screen.findByText("Daily snapshot · Wed 10 Mar");
  });

  it("says so when the API has no snapshot of the day", async () => {
    renderApp({ path: "/snapshots?period=2027-01-04" });

    const sentence = await screen.findByText("No snapshot of Mon 4 Jan.");
    expect(titles()).toEqual(["Snapshots"]);
    const cards = document.querySelectorAll('[data-slot="card"]');
    expect(texts(cards)).toEqual(["No snapshot of Mon 4 Jan."]);
    expect(cards[0]?.contains(sentence)).toBe(true);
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

  it.each([
    { name: "a frozen day", day: "2027-01-12", isFrozen: true, seconds: 11, requests: 1 },
    { name: "a frozen day", day: "2027-01-12", isFrozen: true, seconds: 240, requests: 1 },
    { name: "an open day", day: "2027-03-10", isFrozen: false, seconds: 5, requests: 1 },
    { name: "an open day", day: "2027-03-10", isFrozen: false, seconds: 11, requests: 2 },
  ])("asks $requests time(s) for $name opened twice, $seconds seconds apart", async (row) => {
    const { day, isFrozen, seconds, requests } = row;
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { router, server } = renderApp({
      path: `/snapshots?period=${day}`,
      answers: { [pathOf(day)]: snapshot(day, isFrozen) },
    });
    const asked = () =>
      server.requests.filter((request: StubRequest) => request.path === pathOf(day)).length;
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
