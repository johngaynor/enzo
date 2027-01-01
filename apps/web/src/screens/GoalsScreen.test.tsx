import type { GoalWithStatus } from "@enzo/shared";
import { screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

type Own = Partial<GoalWithStatus> & Pick<GoalWithStatus, "id" | "title">;

/** A made-up goal, active and on pace unless the test says otherwise. */
function goal(own: Own): GoalWithStatus {
  return {
    why: null,
    targetDate: "2027-03-28",
    droppedAt: null,
    achievedOn: null,
    status: "active",
    progress: { finished: 3, total: 5 },
    pace: "on_pace",
    ...own,
  };
}

const book = goal({ id: 7, title: "Finish the first draft of the book" });
const passport = goal({
  id: 2,
  title: "Renew the passport",
  targetDate: "2027-02-28",
  status: "dropped",
  droppedAt: "2027-02-01T09:00:00.000Z",
  progress: { finished: 0, total: 2 },
});

async function openGoals(goals: GoalWithStatus[]) {
  const app = renderApp({ path: "/goals", answers: { "/api/goals": goals } });
  await screen.findByRole("heading", { level: 1, name: "Goals" });
  return app;
}

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part: ParentNode) =>
  all(slot, part).map((element) => element.textContent);

/** The word of each status shown in a part. Each must have its icon. */
function statuses(part: ParentNode) {
  return all("status-label", part).map((label) => {
    expect(label.querySelector("svg")).not.toBeNull();
    return label.textContent;
  });
}

/** The names and addresses of the links in a part. */
const links = (part: HTMLElement) =>
  within(part)
    .getAllByRole("link")
    .map((link) => [link.textContent, link.getAttribute("href")]);

/** The titles of the cards that come after the active goals' place. */
const groupsAfter = (place: HTMLElement) =>
  all("card")
    .filter((card) => place.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING)
    .filter((card) => !place.contains(card))
    .map((card) => within(card).getByRole("heading", { level: 2 }).textContent);

function grid(): HTMLElement {
  const [element] = all("card-grid");
  if (!element) {
    throw new Error("no grid of active goals on the page");
  }
  return element;
}

describe("the Goals screen", () => {
  it("shows each active goal in a card, in the order the API gives", async () => {
    const { server } = await openGoals([
      goal({ id: 5, title: "Run a half marathon", why: "To see if I can train for months." }),
      goal({
        id: 9,
        title: "Pass the Spanish B1 exam",
        targetDate: "2028-01-14",
        progress: { finished: 1, total: 4 },
        pace: "off_pace",
      }),
      goal({
        id: 1,
        title: "Set up the home office",
        why: "",
        targetDate: "2027-03-12",
        progress: { finished: 0, total: 0 },
        pace: null,
      }),
    ]);

    const shown = all("card", grid()).map((card) => ({
      links: links(card),
      caption: texts("card-caption", card),
      why: texts("card-note", card),
      count: texts("progress-bar-count", card),
      pace: statuses(card),
    }));
    expect(shown).toEqual([
      {
        links: [["Run a half marathon", "/goals/5"]],
        caption: ["by 28 Mar"],
        why: ["To see if I can train for months."],
        count: ["3 of 5"],
        pace: ["On pace"],
      },
      {
        links: [["Pass the Spanish B1 exam", "/goals/9"]],
        caption: ["by 14 Jan 2028"],
        why: [],
        count: ["1 of 4"],
        pace: ["Off pace"],
      },
      {
        links: [["Set up the home office", "/goals/1"]],
        caption: ["by 12 Mar"],
        why: [],
        count: ["0 of 0"],
        pace: [],
      },
    ]);
    expect(screen.getByText("Quarter 1, 2027")).toBeTruthy();
    expect(screen.queryByText("No active goals.")).toBeNull();
    expect(server.requests).toHaveLength(1);
  });

  it("shows the ended goals below, in a card for each status", async () => {
    await openGoals([
      passport,
      goal({ id: 8, title: "Read 12 books", status: "missed", targetDate: "2026-12-31" }),
      goal({
        id: 6,
        title: "Repaint the kitchen",
        status: "achieved",
        targetDate: "2027-02-28",
        achievedOn: "2027-02-20",
        progress: { finished: 5, total: 5 },
      }),
      book,
      goal({
        id: 3,
        title: "Learn to swim",
        status: "achieved",
        targetDate: "2027-01-31",
        achievedOn: "2027-01-30",
        progress: { finished: 2, total: 2 },
      }),
    ]);

    expect(links(grid())).toEqual([[book.title, "/goals/7"]]);
    expect(groupsAfter(grid())).toEqual(["Achieved", "Missed", "Dropped"]);
    const rows = all("list").map((list) =>
      all("list-row", list).map((row) => [
        ...links(row),
        ...texts("list-row-detail", row),
        ...statuses(row),
      ]),
    );
    expect(rows).toEqual([
      [
        [["Repaint the kitchen", "/goals/6"], "by 28 Feb · 5 of 5", "Achieved"],
        [["Learn to swim", "/goals/3"], "by 31 Jan · 2 of 2", "Achieved"],
      ],
      [[["Read 12 books", "/goals/8"], "by 31 Dec 2026 · 3 of 5", "Missed"]],
      [[["Renew the passport", "/goals/2"], "by 28 Feb · 0 of 2", "Dropped"]],
    ]);
  });

  it("has no card for a status that no goal has", async () => {
    await openGoals([book, passport]);

    expect(groupsAfter(grid())).toEqual(["Dropped"]);
  });

  it.each([
    { name: "no goals at all", goals: [], groups: [] },
    { name: "only ended goals", goals: [passport], groups: ["Dropped"] },
  ])("says that there are no active goals, with $name", async ({ goals, groups }) => {
    await openGoals(goals);

    const empty = screen.getByText("No active goals.").closest<HTMLElement>('[data-slot="card"]');
    expect(empty?.querySelector('[data-slot="empty-state"]')).toBeTruthy();
    expect(empty && groupsAfter(empty)).toEqual(groups);
    expect(all("card-grid")).toEqual([]);
  });
});
