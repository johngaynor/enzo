import type {
  ApiError,
  DeliverableDetail,
  DeliverableWithState,
  GoalDetail,
  GoalWithStatus,
} from "@enzo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { chatStatuses } from "../test/chatStatus.ts";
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

/** A goal as the list of goals gives it. */
function listed({ deliverables, dateChanges, ...own }: GoalDetail): GoalWithStatus {
  return own;
}

/** Opens a goal's screen. `list` is what the server answers for the list of goals. */
async function openGoal(shown: GoalDetail, list: unknown = [listed(shown)]) {
  const app = renderApp({
    path: `/goals/${shown.id}`,
    answers: { [`/api/goals/${shown.id}`]: shown, "/api/goals": list },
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
  it.each<{
    name: string;
    own: Partial<GoalDetail>;
    statuses: string[];
    about: string[];
    buttons: string[];
  }>([
    {
      name: "active and on pace",
      own: { why: "To see if I can train for months." },
      statuses: ["Active", "On pace"],
      about: ["2 of 5", "Target dateSun 28 Mar", "WhyTo see if I can train for months."],
      buttons: ["Add deliverable", "Edit goal", "Drop goal", "Delete goal"],
    },
    {
      name: "active and off pace, due next year, with no why",
      own: { pace: "off_pace", targetDate: "2028-01-14" },
      statuses: ["Active", "Off pace"],
      about: ["2 of 5", "Target dateFri 14 Jan 2028"],
      buttons: ["Add deliverable", "Edit goal", "Drop goal", "Delete goal"],
    },
    {
      name: "active with no deliverables and an empty why",
      own: { why: "", pace: null, progress: { finished: 0, total: 0 } },
      statuses: ["Active"],
      about: ["0 of 0", "Target dateSun 28 Mar"],
      buttons: ["Add deliverable", "Edit goal", "Drop goal", "Delete goal"],
    },
    {
      name: "achieved",
      own: { status: "achieved", achievedOn: "2027-03-01", progress: { finished: 5, total: 5 } },
      statuses: ["Achieved"],
      about: ["5 of 5", "Target dateSun 28 Mar"],
      buttons: ["Edit goal", "Delete goal"],
    },
    {
      name: "missed",
      own: { status: "missed", targetDate: "2027-02-28", pace: "off_pace" },
      statuses: ["Missed"],
      about: ["2 of 5", "Target dateSun 28 Feb"],
      buttons: ["Edit goal", "Delete goal"],
    },
    {
      name: "dropped",
      own: { status: "dropped", droppedAt: "2027-02-01T09:00:00.000Z" },
      statuses: ["Dropped"],
      about: ["2 of 5", "Target dateSun 28 Mar"],
      buttons: ["Edit goal", "Delete goal"],
    },
  ])("shows how a goal stands that is $name", async ({ own, statuses, about, buttons }) => {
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
    const inHeader = all("button", all("page-header")[0]);
    expect(inHeader.map(({ textContent }) => textContent)).toEqual(buttons);
    const primary = inHeader.filter(({ classList }) => classList.contains("bg-primary"));
    expect(primary.map(({ textContent }) => textContent)).toEqual(
      buttons.filter((name) => name === "Add deliverable"),
    );
    expect(server.requests.map(({ path }) => path)).toEqual([
      "/api/goals/5",
      "/api/goals",
      "/api/settings",
    ]);
  });

  it("lists the goal's deliverables in the order the API gives, with About after them", async () => {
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

type User = ReturnType<typeof userEvent.setup>;

const spanish = listed(goal({ id: 9, title: "Pass the Spanish B1 exam" }));
const passport = listed(
  goal({
    id: 2,
    title: "Renew the passport",
    status: "dropped",
    droppedAt: "2027-02-01T09:00:00.000Z",
  }),
);

const shoes = deliverable({
  id: 25,
  title: "Buy race shoes",
  startDate: "2027-02-01",
  dueDate: "2027-03-07",
  state: "overdue",
});
const taper = deliverable({
  id: 30,
  title: "Taper and race day",
  startDate: "2027-03-08",
  dueDate: "2027-03-28",
});
const race = deliverable({
  id: 33,
  title: "Run a 15 km race",
  startDate: "2027-03-15",
  dueDate: "2027-03-21",
  state: "upcoming",
});
const finished = (own: DeliverableWithState): DeliverableWithState => ({
  ...own,
  state: "finished",
  finishedOn: "2027-03-10",
});
const detailOf = (own: DeliverableWithState): DeliverableDetail => ({
  ...own,
  dateChanges: [],
  tasks: [],
});

const refusal: ApiError = { error: "Something went wrong on the server.", code: "internal" };
const gone: ApiError = {
  error: "There is no deliverable with that number.",
  code: "not_found",
};

const button = (name: string) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByRole("textbox", { name });
const box = (name: string) => screen.getByRole("checkbox", { name });
const boxState = (name: string) => ({
  checked: box(name).getAttribute("aria-checked") === "true",
  disabled: box(name).getAttribute("aria-disabled") === "true",
});
const goalPicker = () => screen.getByRole("combobox", { name: "Goal" });

/** The goals that the dialog offers. The list stays open, with the focus on the picked one. */
async function openGoalPicker(user: User) {
  const picked = goalPicker().textContent ?? "";
  await user.click(field("Title"));
  await user.tab();
  await user.keyboard("{Enter}");
  const option = await screen.findByRole("option", { name: picked });
  await waitFor(() => expect(document.activeElement).toBe(option));
  return screen.getAllByRole("option").map(({ textContent }) => textContent);
}

/** Picks a day of March 2027 in the date picker with this label, which shows `from` now. */
async function changeDay(user: User, label: string, from: string, to: string) {
  await user.click(button(`${label}, ${from}`));
  await user.click(await screen.findByRole("button", { name: to }));
  await screen.findByRole("button", { name: `${label}, ${to}` });
}

/** Opens a goal's screen, with ways to change its deliverables and to see what was written. */
async function openToChange(shown: GoalDetail, list?: unknown) {
  const app = await openGoal(shown, list);
  const user = userEvent.setup();
  const { answers, requests } = app.server;
  return {
    ...app,
    user,
    /** Has the server take a write, answer it with `answer`, and give the goal like this from then on. */
    take: (write: string, after: GoalDetail, answer: unknown) => {
      answers[write] = () => {
        answers["/api/goals/5"] = after;
        return answer;
      };
    },
    /** Has the server hold its answer to a write until the function this returns is called. */
    hold: (write: string, answer: unknown) => {
      let release = () => {};
      answers[write] = () =>
        new Promise((resolve) => {
          release = () => resolve(answer);
        });
      return () => release();
    },
    pick: async (title: string, item: string) => {
      await user.click(button(`Open the menu for ${title}`));
      await user.click(await screen.findByRole("menuitem", { name: item }));
    },
    writes: () =>
      requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path, body }) => [`${method} ${path}`, body]),
  };
}

/** What the screen says of the goal: its count, its statuses, and the caption of its deliverables. */
const standing = () => [
  ...texts("progress-bar-count", cardOf("About")),
  ...texts("status-label", cardOf("About")),
  ...texts("card-caption", cardOf("Deliverables")),
];

describe("adding a deliverable to the goal", () => {
  it("has this goal picked, and shows the deliverable once it is saved", async () => {
    const { user, take, writes } = await openToChange(goal(), [listed(goal()), spanish, passport]);
    const sent = {
      title: "Book the train",
      goalId: 5,
      startDate: "2027-03-10",
      dueDate: "2027-03-28",
      notes: null,
    };
    const added = deliverable({ id: 50, ...sent });
    take(
      "POST /api/deliverables",
      goal({ progress: { finished: 2, total: 6 }, deliverables: [added] }),
      Response.json(detailOf(added), { status: 201 }),
    );

    await user.click(button("Add deliverable"));
    await screen.findByRole("dialog", { name: "Add deliverable" });
    expect(goalPicker().textContent).toBe("Run a half marathon");
    expect(await openGoalPicker(user)).toEqual(["Run a half marathon", "Pass the Spanish B1 exam"]);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
    await user.type(field("Title"), sent.title);
    await changeDay(user, "Start date", "Pick a day", "Wed 10 Mar");
    await changeDay(user, "Due date", "Pick a day", "Sun 28 Mar");
    await user.click(button("Add deliverable"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(texts("list-row-title", cardOf("Deliverables"))).toEqual([sent.title]);
    expect(standing()).toEqual(["2 of 6", "Active", "On pace", "2 of 6 finished"]);
    expect(writes()).toEqual([["POST /api/deliverables", sent]]);
  });

  it("stays on the screen while the dialog holds something typed", async () => {
    const { user, router, server } = await openToChange(goal());
    server.answers["/api/settings"] = [];
    server.answers["/api/backups"] = { lastBackupAt: null };
    server.answers["/api/chat/status"] = chatStatuses.missing;
    await user.click(button("Add deliverable"));
    await screen.findByRole("dialog", { name: "Add deliverable" });
    await user.type(field("Title"), "Book the train");

    // Not awaited, since a blocked navigation may never settle.
    void router.navigate({ to: "/settings" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(field("Title")).toHaveProperty("value", "Book the train");

    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    void router.navigate({ to: "/settings" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  });

  it("offers this goal alone when the list of goals can't be read", async () => {
    const { user } = await openToChange(goal(), Response.json(refusal, { status: 500 }));

    await user.click(button("Add deliverable"));
    await screen.findByRole("dialog", { name: "Add deliverable" });
    expect(await openGoalPicker(user)).toEqual(["Run a half marathon"]);
  });
});

describe("finishing a deliverable of the goal and reopening it", () => {
  const missed = { status: "missed", targetDate: "2027-02-28" } as const;
  const achieved = { status: "achieved", achievedOn: "2027-03-10" } as const;
  const dropped = { status: "dropped", droppedAt: "2027-02-01T09:00:00.000Z" } as const;

  it.each<{
    name: string;
    before: Partial<GoalDetail>;
    after: Partial<GoalDetail>;
    others: DeliverableWithState[];
    shown: { before: string[]; after: string[] };
  }>([
    {
      name: "an active goal, which is then achieved",
      before: { pace: "off_pace" },
      after: achieved,
      others: [],
      shown: {
        before: ["0 of 1", "Active", "Off pace", "0 of 1 finished"],
        after: ["1 of 1", "Achieved", "1 of 1 finished"],
      },
    },
    {
      name: "an active goal with another left",
      before: { pace: "off_pace" },
      after: { pace: "on_pace" },
      others: [taper],
      shown: {
        before: ["0 of 2", "Active", "Off pace", "0 of 2 finished"],
        after: ["1 of 2", "Active", "On pace", "1 of 2 finished"],
      },
    },
    {
      name: "a missed goal, which is then achieved",
      before: { ...missed, pace: "off_pace" },
      after: { ...missed, ...achieved },
      others: [],
      shown: {
        before: ["0 of 1", "Missed", "0 of 1 finished"],
        after: ["1 of 1", "Achieved", "1 of 1 finished"],
      },
    },
    {
      name: "a dropped goal, which stays dropped",
      before: { ...dropped, pace: "off_pace" },
      after: dropped,
      others: [],
      shown: {
        before: ["0 of 1", "Dropped", "0 of 1 finished"],
        after: ["1 of 1", "Dropped", "1 of 1 finished"],
      },
    },
  ])("shows what the server gives, both ways, for $name", async (row) => {
    const total = 1 + row.others.length;
    const before = goal({
      ...row.before,
      progress: { finished: 0, total },
      deliverables: [shoes, ...row.others],
    });
    const after = goal({
      ...row.after,
      progress: { finished: 1, total },
      deliverables: [finished(shoes), ...row.others],
    });
    const { user, take, writes } = await openToChange(before);
    take("POST /api/deliverables/25/finish", after, detailOf(finished(shoes)));
    take("POST /api/deliverables/25/reopen", before, detailOf(shoes));
    for (const { title } of before.deliverables) {
      expect(button(`Open the menu for ${title}`)).toBeTruthy();
    }
    expect(boxState(shoes.title)).toEqual({ checked: false, disabled: false });
    expect(standing()).toEqual(row.shown.before);

    await user.click(box(shoes.title));
    await waitFor(() => expect(boxState(shoes.title)).toEqual({ checked: true, disabled: false }));
    expect(standing()).toEqual(row.shown.after);
    expect(await screen.findByText("Buy race shoes finished.")).toBeTruthy();

    await user.click(box(shoes.title));
    await waitFor(() => expect(boxState(shoes.title)).toEqual({ checked: false, disabled: false }));
    expect(standing()).toEqual(row.shown.before);
    expect(writes().map(([write]) => write)).toEqual([
      "POST /api/deliverables/25/finish",
      "POST /api/deliverables/25/reopen",
    ]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("editing a deliverable of the goal", () => {
  it.each<{
    name: string;
    own: Partial<GoalDetail>;
    change: (user: User) => Promise<void>;
    sent: Partial<DeliverableWithState>;
    left: DeliverableWithState[];
    details: string[];
  }>([
    {
      name: "a new due date",
      own: {},
      change: (user) => changeDay(user, "Due date", "Sun 21 Mar", "Sat 27 Mar"),
      sent: { dueDate: "2027-03-27" },
      left: [{ ...race, dueDate: "2027-03-27" }, taper],
      details: ["15 to 27 Mar", "8 to 28 Mar"],
    },
    {
      name: "another goal, from one that is over",
      own: { status: "missed", targetDate: "2027-02-28" },
      change: async (user) => {
        expect(goalPicker().textContent).toBe("Run a half marathon");
        expect(await openGoalPicker(user)).toEqual([
          "Run a half marathon",
          "Pass the Spanish B1 exam",
        ]);
        await user.keyboard("{ArrowDown}");
        const other = screen.getByRole("option", { name: spanish.title });
        await waitFor(() => expect(document.activeElement).toBe(other));
        await user.keyboard("{Enter}");
        await waitFor(() => expect(goalPicker().textContent).toBe(spanish.title));
      },
      sent: { goalId: 9 },
      left: [taper],
      details: ["8 to 28 Mar"],
    },
  ])("saves and shows the change, with $name", async ({ own, change, sent, left, details }) => {
    const before = goal({
      ...own,
      progress: { finished: 0, total: 2 },
      deliverables: [race, taper],
    });
    const app = await openToChange(before, [listed(before), spanish, passport]);
    const { user, take, pick, writes } = app;
    take(
      "PATCH /api/deliverables/33",
      { ...before, progress: { finished: 0, total: left.length }, deliverables: left },
      detailOf({ ...race, ...sent }),
    );

    await pick(race.title, "Edit deliverable");
    await screen.findByRole("dialog", { name: "Edit deliverable" });
    await change(user);
    await user.click(button("Save deliverable"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toEqual([["PATCH /api/deliverables/33", sent]]);
    const card = cardOf("Deliverables");
    expect(texts("list-row-title", card)).toEqual(left.map(({ title }) => title));
    expect(texts("list-row-detail", card)).toEqual(details);
    expect(texts("card-caption", card)).toEqual([`0 of ${left.length} finished`]);
  });
});

describe("deleting a deliverable of the goal", () => {
  it("asks first, and deletes it only once that is confirmed", async () => {
    const before = goal({ progress: { finished: 0, total: 2 }, deliverables: [race, taper] });
    const { user, take, pick, writes } = await openToChange(before);
    const after = goal({ progress: { finished: 0, total: 1 }, deliverables: [taper] });
    take("DELETE /api/deliverables/33", after, 204);

    await pick(race.title, "Delete deliverable");
    const question = await screen.findByRole("alertdialog", { name: "Delete this deliverable?" });
    expect(texts("confirmation-text", question)).toEqual([
      "Run a 15 km race will be deleted. Its tasks stay as standalone tasks.",
    ]);
    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(writes()).toEqual([]);

    await pick(race.title, "Delete deliverable");
    await user.click(await screen.findByRole("button", { name: "Delete deliverable" }));

    await waitFor(() =>
      expect(texts("list-row-title", cardOf("Deliverables"))).toEqual([taper.title]),
    );
    expect(standing()).toEqual(["0 of 1", "Active", "On pace", "0 of 1 finished"]);
    expect(writes()).toEqual([["DELETE /api/deliverables/33", undefined]]);
  });
});

const droppedGoal = goal({ status: "dropped", droppedAt: "2027-03-10T09:00:00.000Z" });

/** Presses a button of the goal's header, which asks first, and gives the question. */
async function ask(user: User, item: "Drop goal" | "Delete goal") {
  await user.click(button(item));
  const title = item === "Drop goal" ? "Drop this goal?" : "Delete this goal?";
  return screen.findByRole("alertdialog", { name: title });
}

/** Presses a button of an open question. */
const answer = (user: User, question: HTMLElement, name: string) =>
  user.click(within(question).getByRole("button", { name }));

const noQuestion = () => waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

type App = Awaited<ReturnType<typeof openToChange>>;

/** Goes to Settings, as John can at any time. */
async function goToSettings({ router, server }: App) {
  server.answers["/api/settings"] = [];
  server.answers["/api/backups"] = { lastBackupAt: null };
  server.answers["/api/chat/status"] = chatStatuses.missing;
  void router.navigate({ to: "/settings" });
  await screen.findByRole("heading", { level: 1, name: "Settings" });
}

/** Has the server give no goal any more. */
function forget({ server }: App) {
  delete server.answers["/api/goals/5"];
  server.answers["/api/goals"] = [];
  server.answers["/api/deliverables"] = [];
}

describe("editing the goal", () => {
  it("starts from the goal, and shows the new target date and how it moved", async () => {
    const first = {
      id: 7,
      goalId: 5,
      oldDate: "2027-03-14",
      newDate: "2027-03-28",
      changedAt: new Date(2026, 11, 6, 19, 42).toISOString(),
    };
    const second = {
      id: 8,
      goalId: 5,
      oldDate: "2027-03-28",
      newDate: "2027-03-31",
      changedAt: new Date(2027, 2, 10, 9, 0).toISOString(),
    };
    const before = goal({ why: "To see if I can train for months.", dateChanges: [first] });
    const after = { ...before, targetDate: "2027-03-31", dateChanges: [first, second] };
    const { user, take, writes } = await openToChange(before);
    take("PATCH /api/goals/5", after, after);

    await user.click(button("Edit goal"));
    await screen.findByRole("dialog", { name: "Edit goal" });
    expect(field("Title")).toHaveProperty("value", before.title);
    expect(field("Why (optional)")).toHaveProperty("value", before.why);
    await changeDay(user, "Target date", "Sun 28 Mar", "Wed 31 Mar");
    await user.click(button("Save goal"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toEqual([["PATCH /api/goals/5", { targetDate: "2027-03-31" }]]);
    expect(texts("detail-list", cardOf("About"))).toEqual(["Target dateWed 31 Mar"]);
    expect(texts("date-change-row", cardOf("Date changes"))).toEqual([
      "Target date moved from 14 Mar to 28 Mar. +14 daysChanged 6 Dec 2026, 19:42",
      "Target date moved from 28 Mar to 31 Mar. +3 daysChanged 10 Mar 2027, 09:00",
    ]);
  });

  it("stays on the screen while the dialog holds an unsaved change", async () => {
    const app = await openToChange(goal());
    const { user, router } = app;
    await user.click(button("Edit goal"));
    await screen.findByRole("dialog", { name: "Edit goal" });
    await user.type(field("Title"), " again");

    // Not awaited, since a blocked navigation may never settle.
    void router.navigate({ to: "/settings" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(field("Title")).toHaveProperty("value", "Run a half marathon again");

    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await goToSettings(app);
  });
});

describe("dropping the goal", () => {
  it("asks first, and then shows it as dropped on the same screen", async () => {
    const { user, router, take, writes } = await openToChange(goal());
    take("POST /api/goals/5/drop", droppedGoal, droppedGoal);

    const question = await ask(user, "Drop goal");
    expect(texts("confirmation-text", question)).toEqual([
      "Run a half marathon leaves the active list and stays in the records as dropped.",
    ]);
    await answer(user, question, "Cancel");
    await noQuestion();
    expect(writes()).toEqual([]);

    await answer(user, await ask(user, "Drop goal"), "Drop goal");
    await noQuestion();
    await waitFor(() => expect(texts("status-label", cardOf("About"))).toEqual(["Dropped"]));
    expect(screen.queryByRole("button", { name: "Drop goal" })).toBeNull();
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(writes()).toEqual([["POST /api/goals/5/drop", undefined]]);
  });
});

describe("deleting the goal", () => {
  it("asks first, and then opens Goals in place of the goal's address", async () => {
    const app = await openToChange(goal());
    const { user, router, server, writes } = app;
    await goToSettings(app);
    void router.navigate({ to: "/goals/$goalId", params: { goalId: 5 } });
    await screen.findByRole("heading", { level: 1, name: "Run a half marathon" });
    server.answers["DELETE /api/goals/5"] = () => {
      forget(app);
      return 204;
    };

    const question = await ask(user, "Delete goal");
    expect(texts("confirmation-text", question)).toEqual([
      "Run a half marathon and its 5 deliverables will be deleted. Their tasks stay as standalone tasks.To keep the goal in the records, drop it instead.",
    ]);
    await answer(user, question, "Cancel");
    await noQuestion();
    expect(writes()).toEqual([]);

    await answer(user, await ask(user, "Delete goal"), "Delete goal");
    await screen.findByRole("heading", { level: 1, name: "Goals" });
    await screen.findByText("No active goals.");
    expect(router.state.location.pathname).toBe("/goals");
    expect(writes()).toEqual([["DELETE /api/goals/5", undefined]]);

    router.history.back();
    await screen.findByRole("heading", { level: 1, name: "Settings" });
  });

  it("can drop it instead, and then stays on its screen", async () => {
    const { user, router, take, writes } = await openToChange(goal());
    take("POST /api/goals/5/drop", droppedGoal, droppedGoal);

    await answer(user, await ask(user, "Delete goal"), "Drop goal");

    await waitFor(() => expect(texts("status-label", cardOf("About"))).toEqual(["Dropped"]));
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(writes()).toEqual([["POST /api/goals/5/drop", undefined]]);
  });

  it("can't be asked for twice, and leaves John where he went meanwhile", async () => {
    const app = await openToChange(goal());
    const { user, router, queryClient, hold } = app;
    const release = hold("DELETE /api/goals/5", 204);
    await answer(user, await ask(user, "Delete goal"), "Delete goal");
    await noQuestion();
    const inHeader = all("button", all("page-header")[0]);
    expect(inHeader.map((element) => element.hasAttribute("disabled"))).toEqual([
      true,
      true,
      true,
      true,
    ]);

    await goToSettings(app);
    forget(app);
    release();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("opens Goals though a dialog about one of its deliverables holds an unsaved change", async () => {
    const app = await openToChange(goal({ deliverables: [race] }));
    const { user, hold, pick } = app;
    const release = hold("DELETE /api/goals/5", 204);
    await answer(user, await ask(user, "Delete goal"), "Delete goal");
    await noQuestion();
    await pick(race.title, "Edit deliverable");
    await screen.findByRole("dialog", { name: "Edit deliverable" });
    await user.type(field("Title"), " again");

    forget(app);
    release();
    await screen.findByText("No active goals.");
    expect(app.router.state.location.pathname).toBe("/goals");
  });

  it("shows the not found screen when no answer came and the goal is gone", async () => {
    const app = await openToChange(goal());
    const { user, router, server } = app;
    server.answers["DELETE /api/goals/5"] = () => {
      forget(app);
      return new TypeError("Failed to fetch");
    };
    await answer(user, await ask(user, "Delete goal"), "Delete goal");

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(button("Try again"));
    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(screen.queryByText("Run a half marathon")).toBeNull();
  });
});

describe("a change to the goal or a deliverable of it that failed", () => {
  const drop = {
    does: "a drop of the goal",
    start: shoes,
    write: "POST /api/goals/5/drop",
    item: "Drop goal" as const,
  };
  const removeGoal = {
    does: "a delete of the goal",
    start: shoes,
    write: "DELETE /api/goals/5",
    item: "Delete goal" as const,
  };
  const finish = { does: "a finish", start: shoes, write: "POST /api/deliverables/25/finish" };
  const reopen = {
    does: "a reopen",
    start: finished(shoes),
    write: "POST /api/deliverables/25/reopen",
  };
  const remove = { does: "a delete", start: shoes, write: "DELETE /api/deliverables/25" };
  const refused = { name: "was refused", answers: true, says: refusal.error };
  const unanswered = (says: string) => ({ name: "got no answer", answers: false, says });

  it.each<{
    does: string;
    name: string;
    start: DeliverableWithState;
    write: string;
    /** The button of the goal's header that asks for it. Without one, it is done to the deliverable. */
    item?: "Drop goal" | "Delete goal";
    answers: boolean;
    says: string;
  }>([
    { ...drop, ...refused },
    {
      ...drop,
      ...unanswered(
        "The server didn't answer, so the goal may already be dropped. Check its status before you drop it again.",
      ),
    },
    { ...removeGoal, ...refused },
    {
      ...removeGoal,
      ...unanswered(
        "The server didn't answer when you deleted the goal. It is still here, so you can delete it again.",
      ),
    },
    { ...finish, ...refused },
    {
      ...finish,
      ...unanswered(
        "The server didn't answer, so the deliverable may already be finished. Check the list before you finish it again.",
      ),
    },
    { ...reopen, ...refused },
    {
      ...reopen,
      ...unanswered(
        "The server didn't answer, so the deliverable may already be reopened. Check the list before you reopen it again.",
      ),
    },
    { ...remove, ...refused },
    {
      ...remove,
      ...unanswered(
        "The server didn't answer, so the deliverable may already be deleted. Check the list before you delete it again.",
      ),
    },
  ])("says why under the header until the next write, after $does that $name", async (row) => {
    const app = await openToChange(goal({ deliverables: [row.start, taper] }));
    const { user, server, hold, pick } = app;
    server.answers[row.write] = row.answers
      ? Response.json(refusal, { status: 500 })
      : new TypeError("Failed to fetch");

    if (row.item) {
      await answer(user, await ask(user, row.item), row.item);
    } else if (row.write.startsWith("DELETE")) {
      await pick(shoes.title, "Delete deliverable");
      await user.click(await screen.findByRole("button", { name: "Delete deliverable" }));
    } else {
      await user.click(box(shoes.title));
    }
    if (!row.answers) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await user.click(button("Try again"));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    const [header] = all("page-header");
    expect(header?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(cardOf("Deliverables"))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );

    const release = hold("POST /api/deliverables/30/finish", detailOf(finished(taper)));
    await user.click(box(taper.title));
    await waitFor(() => expect(boxState(taper.title).disabled).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
    release();
    await waitFor(() => expect(boxState(taper.title).disabled).toBe(false));
  });

  it("says each different reason once when three were refused at once", async () => {
    const all = [shoes, taper, race];
    const { user, hold } = await openToChange(goal({ deliverables: all }));
    const refuse = [
      hold("POST /api/deliverables/25/finish", Response.json(refusal, { status: 500 })),
      hold("POST /api/deliverables/30/finish", Response.json(refusal, { status: 500 })),
      hold("POST /api/deliverables/33/finish", Response.json(gone, { status: 404 })),
    ];
    const busy = () => all.map(({ title }) => boxState(title).disabled);

    for (const { title } of all) {
      await user.click(box(title));
    }
    await waitFor(() => expect(busy()).toEqual([true, true, true]));
    for (const answer of refuse) {
      answer();
    }

    await waitFor(() => expect(busy()).toEqual([false, false, false]));
    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    const said = screen.getAllByRole("alert").map(({ textContent }) => textContent);
    expect(said.sort()).toEqual([refusal.error, gone.error].sort());
  });
});

describe("a goal that doesn't exist", () => {
  it("shows the not found screen", async () => {
    const { server } = renderApp({ path: "/goals/99999" });

    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(server.requests.map(({ path }) => path)).toEqual(["/api/goals/99999", "/api/settings"]);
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
