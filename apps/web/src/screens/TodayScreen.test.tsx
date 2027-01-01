import type { DeliverableWithState, TaskWithHistory } from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type RenderAppOptions, renderApp, type StubRequest } from "../test/renderApp.tsx";

type Own = Partial<TaskWithHistory> & Pick<TaskWithHistory, "id" | "title">;

/** A made-up task for Wed 10 Mar, open and with no history unless the test says otherwise. */
function task(own: Own): TaskWithHistory {
  return {
    day: "2027-03-10",
    deliverableId: null,
    doneOn: null,
    position: 0,
    carryOverCount: 0,
    movedFrom: null,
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
};

/** A time on Wed 10 Mar, on the app's clock. */
const at = (hours: number, minutes: number) => new Date(2027, 2, 10, hours, minutes);

async function openToday(tasks: unknown, now?: RenderAppOptions["now"]) {
  const app = renderApp({
    path: "/",
    now,
    answers: { "/api/tasks": tasks, "/api/deliverables": [longRun] },
  });
  await screen.findByRole("heading", { level: 1, name: "Today" });
  return app;
}

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part?: ParentNode) =>
  all(slot, part).map((element) => element.textContent);

const yesterdayLink = () => screen.queryByRole("link", { name: "Open yesterday" });
const openUntil = () => screen.queryByText("Open until 12:00");

afterEach(() => {
  vi.useRealTimers();
});

describe("the Today screen", () => {
  it("lists the tasks in the order the API gives, with the done ones checked and muted", async () => {
    const { server } = await openToday([
      task({ id: 8, title: "Run 6 miles", doneOn: "2027-03-10" }),
      task({ id: 3, title: "Write 800 words of chapter 3" }),
      task({ id: 11, title: "Spanish lesson 14" }),
      task({ id: 1, title: "Call the dentist" }),
      task({ id: 9, title: "Order a desk lamp" }),
      task({ id: 2, title: "Review next week's plan", doneOn: "2027-03-10" }),
    ]);

    const card = screen.getByRole("heading", { level: 2, name: "Tasks" }).closest("section");
    expect(card && texts("card-caption", card)).toEqual(["2 of 6 done"]);
    const rows = all("list-row", card ?? undefined).map((row) => {
      const [title] = all("list-row-title", row);
      const box = within(row).getByRole("checkbox", { name: title?.textContent ?? "" });
      expect(box.hasAttribute("data-disabled")).toBe(true);
      return {
        title: title?.textContent,
        checked: box.getAttribute("aria-checked"),
        muted: title?.classList.contains("text-muted-foreground"),
      };
    });
    expect(rows).toEqual([
      { title: "Run 6 miles", checked: "true", muted: true },
      { title: "Write 800 words of chapter 3", checked: "false", muted: false },
      { title: "Spanish lesson 14", checked: "false", muted: false },
      { title: "Call the dentist", checked: "false", muted: false },
      { title: "Order a desk lamp", checked: "false", muted: false },
      { title: "Review next week's plan", checked: "true", muted: true },
    ]);
    const asked = server.requests.filter((request) => request.path === "/api/tasks");
    expect(asked.map((request) => request.search)).toEqual(["?day=2027-03-10"]);
  });

  it("says under a title what the task belongs to and how it got here", async () => {
    await openToday([
      task({
        id: 1,
        title: "Run 6 miles",
        deliverableId: longRun.id,
        movedFrom: "2027-01-12",
        carryOverCount: 2,
      }),
      task({ id: 2, title: "Call the dentist", carryOverCount: 1 }),
      task({ id: 3, title: "Order a desk lamp", movedFrom: "2026-12-31" }),
      // Taken off today and put back.
      task({ id: 4, title: "Renew the passport", movedFrom: "2027-03-10" }),
      task({ id: 5, title: "Book a sports massage" }),
    ]);

    expect(all("list-row").map((row) => texts("list-row-detail", row))).toEqual([
      ["Complete a 10-mile run · Moved here from Tue 12 Jan · Carried over 2 times"],
      ["Carried over 1 time"],
      ["Moved here from Thu 31 Dec 2026"],
      [],
      [],
    ]);
    // Plain text, with no icon or colour of its own.
    expect(all("list-row-detail").flatMap((detail) => [...detail.children])).toEqual([]);
  });

  it("says so when there are no tasks, with a link to the goals", async () => {
    const { server } = await openToday([]);

    const cards = all("card");
    expect(cards).toHaveLength(1);
    const text = screen.getByText("No tasks planned for today.");
    expect(text.closest('[data-slot="card"] > [data-slot="empty-state"]')).not.toBeNull();
    const link = screen.getByRole("link", { name: "Open goals" });
    expect(cards[0]?.contains(link)).toBe(true);
    expect(link.getAttribute("href")).toBe("/goals");
    expect(screen.queryByRole("heading", { level: 2 })).toBeNull();
    expect([...document.querySelectorAll("h1")].map((title) => title.textContent)).toEqual([
      "Today",
    ]);
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(server.requests.map((request) => request.path).sort()).toEqual([
      "/api/deliverables",
      "/api/tasks",
    ]);
  });

  it.each([
    { time: "09:00", now: at(9, 0), open: true },
    { time: "13:00", now: at(13, 0), open: false },
  ])("names the day, and links to yesterday only while it is open, at $time", async (row) => {
    await openToday([], row.now);

    expect(screen.getByText("Wed 10 Mar")).toBeTruthy();
    expect(yesterdayLink()?.getAttribute("href")).toBe(row.open ? "/yesterday" : undefined);
    expect(openUntil() !== null).toBe(row.open);
  });

  it("drops the link to yesterday within a minute of noon", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = at(11, 59);
    await openToday([], () => clock);
    expect(yesterdayLink()).not.toBeNull();

    clock = at(12, 0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(yesterdayLink()).toBeNull();
    expect(openUntil()).toBeNull();
    expect(screen.getByText("Wed 10 Mar")).toBeTruthy();
  });

  it("moves on to the new day's tasks within a minute of midnight", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = at(23, 59);
    await openToday(
      ({ search }: StubRequest) =>
        search === "?day=2027-03-11"
          ? [task({ id: 2, title: "Call the dentist", day: "2027-03-11" })]
          : [task({ id: 1, title: "Run 6 miles" })],
      () => clock,
    );
    expect(texts("list-row-title")).toEqual(["Run 6 miles"]);
    expect(yesterdayLink()).toBeNull();

    clock = at(24, 0);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(await screen.findByText("Thu 11 Mar")).toBeTruthy();
    await waitFor(() => expect(texts("list-row-title")).toEqual(["Call the dentist"]));
    expect(yesterdayLink()).not.toBeNull();
    expect(openUntil()).not.toBeNull();
  });

  it("looks at the clock again as soon as the page is back in view", async () => {
    let clock = at(11, 0);
    await openToday([], () => clock);
    expect(yesterdayLink()).not.toBeNull();

    clock = at(13, 0);
    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
    });

    expect(yesterdayLink()).toBeNull();
  });
});
