import type { DayList, DayTask, DeliverableWithState } from "@enzo/shared";
import { act, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type RenderAppOptions, renderApp } from "../test/renderApp.tsx";

const TODAY = "2027-03-10";
const YESTERDAY = "2027-03-09";
const path = `/api/days/${YESTERDAY}`;

/** A made-up task on yesterday's list, open and on no other day unless the test says otherwise. */
function task(own: Partial<DayTask> & Pick<DayTask, "id" | "title">): DayTask {
  return {
    day: YESTERDAY,
    deliverableId: null,
    doneOn: null,
    position: 0,
    carryOverCount: 0,
    movedFrom: null,
    state: "open",
    ...own,
  };
}

const longRun: DeliverableWithState = {
  id: 34,
  goalId: 5,
  title: "Complete a 10-mile run",
  startDate: "2027-03-01",
  dueDate: "2027-03-28",
  finishedOn: null,
  notes: null,
  state: "in_progress",
  dueAfterGoalTarget: false,
  movedFrom: null,
};

/** A time on Wed 10 Mar, on the app's clock. */
const at = (hours: number, minutes: number) => new Date(2027, 2, 10, hours, minutes);

const list = (tasks: DayTask[], isOpen = true): DayList => ({ day: YESTERDAY, isOpen, tasks });

async function openYesterday(answer: unknown, now: RenderAppOptions["now"] = at(9, 0)) {
  const app = renderApp({
    path: "/yesterday",
    now,
    answers: { [path]: answer, "/api/deliverables": [longRun] },
  });
  await screen.findByRole("heading", { level: 1, name: "Yesterday" });
  return {
    ...app,
    asked: () => app.server.requests.filter((request) => request.path === path).length,
  };
}

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part?: ParentNode) =>
  all(slot, part).map((element) => element.textContent);

/** The way back to Today over the one title, and the link to Today beside it. */
function expectHeader() {
  const title = screen.getByRole("heading", { level: 1 });
  expect(title.textContent).toBe("Yesterday");
  const eyebrow = title.previousElementSibling as HTMLElement;
  expect(eyebrow.textContent).toBe("TodayTue 9 Mar");
  const back = within(eyebrow).getByRole("link", { name: "Today" });
  expect(back.getAttribute("href")).toBe("/");
  expect(back.nextElementSibling?.tagName).toBe("svg");
  expect(screen.getByRole("link", { name: "Go to today" }).getAttribute("href")).toBe("/");
}

const frozenText = "Yesterday is frozen. Nothing here can be changed.";

/** One card that says that yesterday is frozen, and nothing of its tasks. */
function expectFrozen() {
  expect(texts("card")).toEqual([`${frozenText}Open daily snapshot`]);
  expect(screen.getByRole("link", { name: "Open daily snapshot" }).getAttribute("href")).toBe(
    `/snapshots?kind=daily&period=${YESTERDAY}`,
  );
  expect(all("list-row")).toEqual([]);
  expect(screen.queryByRole("checkbox")).toBeNull();
}

afterEach(() => {
  vi.useRealTimers();
});

describe("the Yesterday screen", () => {
  it("lists the day's tasks in the order the API gives, to read, with only the done ones checked", async () => {
    const { asked } = await openYesterday(
      list([
        task({ id: 8, title: "Run 5 miles", state: "done", doneOn: YESTERDAY, position: 4 }),
        task({ id: 3, title: "Spanish lesson 14", day: TODAY, position: 1 }),
        // Carried over, then done today, so it counts for today and not here.
        task({ id: 11, title: "Call the dentist", state: "moved", day: TODAY, doneOn: TODAY }),
        task({ id: 1, title: "Write 700 words", state: "done", doneOn: YESTERDAY, position: 3 }),
        task({ id: 9, title: "Pay the electricity bill", day: TODAY, position: 5 }),
        task({ id: 2, title: "Book the physio", state: "done", doneOn: YESTERDAY, position: 2 }),
      ]),
    );

    expect(asked()).toBe(1);
    expectHeader();
    expect(screen.getByRole("heading", { level: 2 }).textContent).toBe("Tasks");
    expect(texts("card-caption")).toEqual(["3 of 6 done"]);
    const rows = all("list-row").map((row) => {
      const [title] = all("list-row-title", row);
      const box = within(row).getByRole("checkbox", { name: title?.textContent ?? "" });
      return [
        title?.textContent,
        box.getAttribute("aria-checked"),
        title?.classList.contains("text-muted-foreground"),
        box.getAttribute("aria-disabled"),
      ];
    });
    expect(rows).toEqual([
      ["Run 5 miles", "true", true, "true"],
      ["Spanish lesson 14", "false", false, "true"],
      ["Call the dentist", "false", false, "true"],
      ["Write 700 words", "true", true, "true"],
      ["Pay the electricity bill", "false", false, "true"],
      ["Book the physio", "true", true, "true"],
    ]);
  });

  it.each<{ name: string; own: Partial<DayTask>; detail: string[] }>([
    {
      name: "an open task on no other day",
      own: { carryOverCount: 2, movedFrom: "2027-03-05" },
      detail: [],
    },
    {
      name: "an open task on today's list",
      own: { day: TODAY, carryOverCount: 1, movedFrom: "2027-03-08" },
      detail: ["Also on today's list"],
    },
    {
      name: "an open task on a later day",
      own: { day: "2027-03-12" },
      detail: ["Also on the list for Fri 12 Mar"],
    },
    { name: "an open task with no day", own: { day: null }, detail: ["Also in Unplanned"] },
    {
      name: "an open task of a deliverable, on today's list",
      own: { day: TODAY, deliverableId: longRun.id },
      detail: ["Complete a 10-mile run · Also on today's list"],
    },
    {
      name: "a task moved to today",
      own: { state: "moved", day: TODAY, doneOn: TODAY },
      detail: ["Moved to Wed 10 Mar"],
    },
    {
      name: "a task moved to no day",
      own: { state: "moved", day: null, doneOn: TODAY },
      detail: ["Moved to unplanned"],
    },
    {
      name: "a done task of a deliverable",
      own: { state: "done", doneOn: YESTERDAY, deliverableId: longRun.id, carryOverCount: 1 },
      detail: ["Complete a 10-mile run"],
    },
  ])("says under the title of $name: $detail", async ({ own, detail }) => {
    await openYesterday(list([task({ id: 1, title: "Run 5 miles", ...own })]));

    expect(texts("list-row-title")).toEqual(["Run 5 miles"]);
    expect(texts("list-row-detail")).toEqual(detail);
  });

  it("says so when there were no tasks", async () => {
    await openYesterday(list([]));

    expect(texts("card")).toEqual(["No tasks planned for yesterday."]);
    expect(texts("empty-state")).toEqual(["No tasks planned for yesterday."]);
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
  });

  const run = task({ id: 1, title: "Run 5 miles" });

  it.each([
    { time: "13:00", now: at(13, 0), isOpen: false, tasks: [run] },
    { time: "13:00", now: at(13, 0), isOpen: false, tasks: [] },
    { time: "09:00", now: at(9, 0), isOpen: false, tasks: [run] },
    { time: "13:00", now: at(13, 0), isOpen: true, tasks: [run] },
  ])("goes by isOpen $isOpen at $time, with $tasks.length task(s)", async (row) => {
    await openYesterday(list(row.tasks, row.isOpen), row.now);

    expectHeader();
    if (row.isOpen) {
      expect(texts("list-row-title")).toEqual(["Run 5 miles"]);
      expect(screen.queryByText(frozenText)).toBeNull();
    } else {
      expectFrozen();
    }
  });

  it("asks again each minute from noon, until the server says that the day is frozen", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = at(11, 58);
    const { server, asked } = await openYesterday(list([run]), () => clock);

    clock = at(11, 59);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(asked()).toBe(1);

    // The server's clock is a little behind.
    clock = at(12, 0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(asked()).toBe(2);
    expect(texts("list-row-title")).toEqual(["Run 5 miles"]);

    server.answers[path] = list([run], false);
    clock = at(12, 1);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    await screen.findByText(frozenText);
    expectFrozen();
    expect(asked()).toBe(3);

    clock = at(12, 2);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    expect(asked()).toBe(3);
  });
});
