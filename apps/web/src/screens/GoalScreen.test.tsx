import type { DeliverableWithState, GoalDetail } from "@enzo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

/** A made-up goal, active and on pace, with no deliverables unless the test says otherwise. */
function goal(own: Partial<GoalDetail> = {}): GoalDetail {
  return {
    id: 5,
    title: "Run a half marathon",
    why: null,
    targetDate: "2027-03-28",
    droppedAt: null,
    achievedOn: null,
    status: "active",
    progress: { finished: 2, total: 5 },
    pace: "on_pace",
    deliverables: [],
    dateChanges: [],
    ...own,
  };
}

type OwnDeliverable = Partial<DeliverableWithState> &
  Pick<DeliverableWithState, "id" | "title" | "startDate" | "dueDate">;

/** A made-up deliverable of that goal, in progress unless the test says otherwise. */
function deliverable(own: OwnDeliverable): DeliverableWithState {
  return {
    goalId: 5,
    finishedOn: null,
    notes: null,
    state: "in_progress",
    dueAfterGoalTarget: false,
    movedFrom: null,
    ...own,
  };
}

async function openGoal(shown: GoalDetail) {
  const app = renderApp({
    path: `/goals/${shown.id}`,
    answers: { [`/api/goals/${shown.id}`]: shown },
  });
  await screen.findByRole("heading", { level: 1, name: shown.title });
  return app;
}

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part: ParentNode) =>
  all(slot, part).map((element) => element.textContent);

/** The card with this title. */
function cardOf(title: string): HTMLElement {
  const card = all("card").find((card) => within(card).queryByRole("heading", { name: title }));
  if (!card) {
    throw new Error(`no card with the title ${title}`);
  }
  return card;
}

describe("the Goal screen", () => {
  it.each<{ name: string; own: Partial<GoalDetail>; statuses: string[]; about: string[] }>([
    {
      name: "active and on pace",
      own: { why: "To see if I can train for months." },
      statuses: ["Active", "On pace"],
      about: ["2 of 5", "Target dateSun 28 Mar", "WhyTo see if I can train for months."],
    },
    {
      name: "active and off pace, due next year, with no why",
      own: { pace: "off_pace", targetDate: "2028-01-14" },
      statuses: ["Active", "Off pace"],
      about: ["2 of 5", "Target dateFri 14 Jan 2028"],
    },
    {
      name: "active with no deliverables and an empty why",
      own: { why: "", pace: null, progress: { finished: 0, total: 0 } },
      statuses: ["Active"],
      about: ["0 of 0", "Target dateSun 28 Mar"],
    },
    {
      name: "achieved",
      own: { status: "achieved", achievedOn: "2027-03-01", progress: { finished: 5, total: 5 } },
      statuses: ["Achieved"],
      about: ["5 of 5", "Target dateSun 28 Mar"],
    },
    {
      name: "missed",
      own: { status: "missed", targetDate: "2027-02-28", pace: "off_pace" },
      statuses: ["Missed"],
      about: ["2 of 5", "Target dateSun 28 Feb"],
    },
    {
      name: "dropped",
      own: { status: "dropped", droppedAt: "2027-02-01T09:00:00.000Z" },
      statuses: ["Dropped"],
      about: ["2 of 5", "Target dateSun 28 Mar"],
    },
  ])("shows how a goal stands that is $name", async ({ own, statuses, about }) => {
    const { server } = await openGoal(goal(own));

    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Run a half marathon");
    const eyebrow = title.previousElementSibling as HTMLElement;
    expect(eyebrow.textContent).toBe("GoalsGoal");
    const back = within(eyebrow).getByRole("link", { name: "Goals" });
    expect(back.getAttribute("href")).toBe("/goals");
    expect(back.nextElementSibling?.tagName).toBe("svg");

    const card = cardOf("About");
    expect(texts("status-label", card)).toEqual(statuses);
    expect([
      ...texts("progress-bar-count", card),
      ...texts("detail-list", card),
      ...texts("labelled-text", card),
    ]).toEqual(about);
    expect(server.requests.map(({ path }) => path)).toEqual(["/api/goals/5"]);
  });

  it("lists the goal's deliverables in the order the API gives, to read, with About after them", async () => {
    await openGoal(
      goal({
        deliverables: [
          deliverable({
            id: 30,
            title: "Taper and race day",
            startDate: "2027-03-08",
            dueDate: "2027-04-02",
            dueAfterGoalTarget: true,
          }),
          deliverable({
            id: 25,
            title: "Buy race shoes",
            startDate: "2026-12-28",
            dueDate: "2027-01-10",
            state: "finished",
            finishedOn: "2027-01-02",
          }),
          deliverable({
            id: 33,
            title: "Run a 15 km race",
            startDate: "2027-03-15",
            dueDate: "2027-03-21",
            state: "upcoming",
          }),
          deliverable({
            id: 12,
            title: "Complete a 10-mile run",
            startDate: "2027-02-18",
            dueDate: "2027-02-28",
            state: "overdue",
          }),
        ],
      }),
    );

    const card = cardOf("Deliverables");
    // The API's count, not one of the rows.
    expect(texts("card-caption", card)).toEqual(["2 of 5 finished"]);
    const rows = all("list-row", card).map((row) => [
      within(row).getByRole("link").textContent,
      within(row).getByRole("link").getAttribute("href"),
      ...texts("list-row-detail", row),
      ...texts("status-label", row),
    ]);
    expect(rows).toEqual([
      [
        "Taper and race day",
        "/deliverables/30",
        "8 Mar to 2 Apr · Due after the goal's target date",
        "In progress",
      ],
      ["Buy race shoes", "/deliverables/25", "28 Dec 2026 to 10 Jan", "Finished 2 Jan"],
      ["Run a 15 km race", "/deliverables/33", "15 to 21 Mar", "Upcoming"],
      ["Complete a 10-mile run", "/deliverables/12", "18 to 28 Feb", "Overdue"],
    ]);
    const muted = all("list-row-title", card).filter((title) =>
      title.classList.contains("text-muted-foreground"),
    );
    expect(muted.map((title) => title.textContent)).toEqual(["Buy race shoes"]);

    const main = screen.getByRole("main");
    expect(within(main).queryByRole("button")).toBeNull();
    expect(within(main).queryByRole("checkbox")).toBeNull();

    // The side column comes after the deliverables, and the phone keeps it.
    const side = cardOf("About").closest("aside");
    expect(side?.contains(card)).toBe(false);
    expect(side?.classList.contains("hidden")).toBe(false);
    expect(card.compareDocumentPosition(cardOf("About"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("says so when the goal has no deliverables", async () => {
    await openGoal(goal({ progress: { finished: 0, total: 0 }, pace: null }));

    const card = cardOf("Deliverables");
    expect(texts("empty-state", card)).toEqual(["No deliverables yet."]);
    expect(all("card-caption", card)).toEqual([]);
    expect(all("list", card)).toEqual([]);
  });

  it("lists each change of the target date in the order the API gives, under About", async () => {
    // In no order of time or id, so that a list the screen sorts itself doesn't pass.
    await openGoal(
      goal({
        dateChanges: [
          {
            id: 8,
            goalId: 5,
            oldDate: "2027-03-14",
            newDate: "2027-03-28",
            changedAt: new Date(2026, 11, 6, 19, 42).toISOString(),
          },
          {
            id: 9,
            goalId: 5,
            oldDate: "2027-03-28",
            newDate: "2028-01-14",
            changedAt: new Date(2027, 0, 9, 8, 14).toISOString(),
          },
          {
            id: 7,
            goalId: 5,
            oldDate: "2027-03-21",
            newDate: "2027-03-14",
            changedAt: new Date(2026, 10, 2, 9, 5).toISOString(),
          },
        ],
      }),
    );

    const card = cardOf("Date changes");
    expect(texts("date-change-row", card)).toEqual([
      "Target date moved from 14 Mar to 28 Mar. +14 daysChanged 6 Dec 2026, 19:42",
      "Target date moved from 28 Mar to 14 Jan 2028. +292 daysChanged 9 Jan 2027, 08:14",
      "Target date moved from 21 Mar to 14 Mar. −7 daysChanged 2 Nov 2026, 09:05",
    ]);
    expect(all("empty-state", card)).toEqual([]);

    // In the side column, which the phone keeps.
    const about = cardOf("About");
    expect(card.closest("aside")).toBe(about.closest("aside"));
    expect(about.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("says so when the target date has not moved", async () => {
    await openGoal(goal({ dateChanges: [] }));

    const card = cardOf("Date changes");
    expect(texts("empty-state", card)).toEqual(["The target date has not moved."]);
    expect(all("list", card)).toEqual([]);
  });
});

describe("a goal that doesn't exist", () => {
  it("shows the not found screen", async () => {
    const { server } = renderApp({ path: "/goals/99999" });

    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(server.requests.map(({ path }) => path)).toEqual(["/api/goals/99999"]);
  });

  it("shows the not found screen once it is deleted, though it was open before", async () => {
    const user = userEvent.setup();
    const { deliverables, dateChanges, ...listed } = goal();
    const { router, server } = await openGoal(goal());
    server.answers["/api/goals"] = [listed];
    server.answers["/api/deliverables"] = deliverables;
    server.answers["DELETE /api/goals/5"] = () => {
      server.answers["/api/goals"] = [];
      delete server.answers["/api/goals/5"];
      return 204;
    };

    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "Goals" }));
    await user.click(
      await screen.findByRole("button", { name: "Open the menu for Run a half marathon" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete goal" }));
    await user.click(await screen.findByRole("button", { name: "Delete goal" }));
    await screen.findByText("No active goals.");
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    router.history.back();

    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(screen.queryByText("Run a half marathon")).toBeNull();
  });
});
