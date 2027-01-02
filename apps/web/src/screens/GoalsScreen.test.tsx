import {
  type ApiError,
  type DailySnapshot,
  type Day,
  type DeliverableDetail,
  type DeliverableWithState,
  daysIn,
  freezesAt,
  type GoalDetail,
  type GoalWithStatus,
  periodFreezesAt,
  periodOf,
  type WeeklySnapshot,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { taskQueries } from "../api/tasks.ts";
import { chatStatuses } from "../test/chatStatus.ts";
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

type OwnDeliverable = Partial<DeliverableWithState> &
  Pick<DeliverableWithState, "id" | "goalId" | "title" | "startDate" | "dueDate">;

/** A made-up deliverable, in progress unless the test says otherwise. */
function deliverable(own: OwnDeliverable): DeliverableWithState {
  return {
    finishedOn: null,
    notes: null,
    state: "in_progress",
    dueAfterGoalTarget: false,
    movedFrom: null,
    ...own,
  };
}

async function openGoals(goals: GoalWithStatus[], deliverables: DeliverableWithState[] = []) {
  const app = renderApp({
    path: "/goals",
    answers: {
      "/api/goals": goals,
      "/api/deliverables": deliverables,
      // One test goes on to Settings.
      "/api/settings": [],
      "/api/backups": { lastBackupAt: null },
      "/api/chat/status": chatStatuses.missing,
    },
  });
  await screen.findByRole("heading", { level: 1, name: "Goals" });
  return app;
}

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part: ParentNode) =>
  all(slot, part).map((element) => element.textContent);

/** The word of each status shown in a part. Each must have its icon, which is a ring for one. */
function statuses(part: ParentNode) {
  return all("status-label", part).map((label) => {
    expect(label.querySelector('[aria-hidden="true"]')).not.toBeNull();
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
    // The goals, the deliverables, and the settings for the navigation.
    expect(server.requests).toHaveLength(3);
  });

  it("lists each active goal's deliverables in its card, in the order the API gives", async () => {
    await openGoals(
      [goal({ id: 5, title: "Run a half marathon" }), book, passport],
      [
        deliverable({
          id: 30,
          goalId: 5,
          title: "Taper and race day",
          startDate: "2027-03-08",
          dueDate: "2027-04-02",
          dueAfterGoalTarget: true,
        }),
        deliverable({
          id: 12,
          goalId: 7,
          title: "Chapter 2 draft",
          startDate: "2027-02-18",
          dueDate: "2027-02-28",
          state: "overdue",
        }),
        deliverable({
          id: 41,
          goalId: 2,
          title: "Take the photo",
          startDate: "2027-02-01",
          dueDate: "2027-02-07",
          state: "overdue",
        }),
        deliverable({
          id: 25,
          goalId: 5,
          title: "Buy race shoes",
          startDate: "2026-12-28",
          dueDate: "2027-01-10",
          state: "finished",
          finishedOn: "2027-01-02",
        }),
        deliverable({
          id: 33,
          goalId: 5,
          title: "Run a 15 km race",
          startDate: "2027-03-15",
          dueDate: "2027-03-21",
          state: "upcoming",
        }),
      ],
    );

    const rows = all("card", grid()).map((card) =>
      all("list-row", card).map((row) => [
        ...links(row),
        ...texts("list-row-detail", row),
        ...statuses(row),
      ]),
    );
    expect(rows).toEqual([
      [
        [
          ["Taper and race day", "/deliverables/30"],
          "8 Mar to 2 Apr · Due after the goal's target date",
          "In progress",
        ],
        [["Buy race shoes", "/deliverables/25"], "28 Dec 2026 to 10 Jan", "Finished 2 Jan"],
        [["Run a 15 km race", "/deliverables/33"], "15 to 21 Mar", "Upcoming"],
      ],
      [[["Chapter 2 draft", "/deliverables/12"], "18 to 28 Feb", "Overdue"]],
    ]);
    const boxes = all("list-row", grid()).map((row) => {
      const [before] = all("list-row-before", row);
      const name = texts("list-row-title", row)[0] ?? "";
      const checkbox = before && within(before).getByRole("checkbox", { name });
      return [name, checkbox?.getAttribute("aria-checked")];
    });
    expect(boxes).toEqual([
      ["Taper and race day", "false"],
      ["Buy race shoes", "true"],
      ["Run a 15 km race", "false"],
      ["Chapter 2 draft", "false"],
    ]);
    const muted = all("list-row-title", grid()).filter((title) =>
      title.classList.contains("text-muted-foreground"),
    );
    expect(muted.map((title) => title.textContent)).toEqual(["Buy race shoes"]);
    expect(screen.queryByText("Take the photo")).toBeNull();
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

const noDay = "Target date, Pick a day";
const march28 = "Target date, Sun 28 Mar";

const button = (name: string) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByRole("textbox", { name });

/** Opens the Goals screen with one goal on it, then the dialog that adds another. */
async function openAddGoal() {
  const app = await openGoals([book]);
  const user = userEvent.setup();
  await user.click(button("Add goal"));
  const dialog = await screen.findByRole("dialog", { name: "Add goal" });
  const posts = () => app.server.requests.filter(({ method }) => method === "POST");
  return { ...app, user, dialog, posts };
}

/** Picks 28 March 2027, in the month that the date picker opens at. */
async function pickMarch28(user: ReturnType<typeof userEvent.setup>) {
  await user.click(button(noDay));
  await user.click(await screen.findByRole("button", { name: "Sun 28 Mar" }));
  await screen.findByRole("button", { name: march28 });
}

describe("adding a goal", () => {
  it.each([
    { name: "no why", typed: "", why: null, notes: [] },
    { name: "a why", typed: "To read more.", why: "To read more.", notes: ["To read more."] },
  ])("waits for the answer, then shows the new goal, with $name", async (row) => {
    const { user, server, posts } = await openAddGoal();
    const added = goal({
      id: 12,
      title: "Read 12 books",
      why: row.why,
      progress: { finished: 0, total: 0 },
      pace: null,
    });
    const detail: GoalDetail = { ...added, deliverables: [], dateChanges: [] };
    let answer = () => {};
    server.answers["POST /api/goals"] = () =>
      new Promise((resolve) => {
        answer = () => {
          server.answers["/api/goals"] = [book, added];
          resolve(Response.json(detail, { status: 201 }));
        };
      });

    await user.type(field("Title"), "  Read 12 books ");
    if (row.typed) {
      await user.type(field("Why (optional)"), row.typed);
    }
    await pickMarch28(user);
    await user.click(button("Add goal"));

    await waitFor(() => expect(button("Add goal")).toHaveProperty("disabled", true));
    // What is changed now would be lost when the answer closes the dialog.
    for (const control of [field("Title"), field("Why (optional)"), button(march28)]) {
      expect(control).toHaveProperty("disabled", true);
    }
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Add goal" })).not.toBeNull();

    answer();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const card = all("card", grid())[1] as HTMLElement;
    expect(links(card)).toEqual([["Read 12 books", "/goals/12"]]);
    expect(texts("card-note", card)).toEqual(row.notes);
    expect(texts("progress-bar-count", card)).toEqual(["0 of 0"]);
    expect(statuses(card)).toEqual([]);
    expect(posts().map(({ path, body }) => [path, body])).toEqual([
      ["/api/goals", { title: "Read 12 books", why: row.why, targetDate: "2027-03-28" }],
    ]);
    expect(server.requests.filter(({ path }) => path === "/api/deliverables")).toHaveLength(2);
  });

  it.each([
    {
      name: "nothing filled in",
      title: "",
      dated: false,
      errors: ["Enter a title.", "Pick a target date."],
    },
    { name: "a title of only spaces", title: "   ", dated: true, errors: ["Enter a title."] },
    { name: "no date", title: "Read 12 books", dated: false, errors: ["Pick a target date."] },
  ])("says what is missing and sends nothing, with $name", async ({ title, dated, errors }) => {
    const { user, dialog, posts } = await openAddGoal();
    if (title) {
      await user.type(field("Title"), title);
    }
    if (dated) {
      await pickMarch28(user);
    }
    expect(texts("field-error", dialog)).toEqual([]);

    await user.click(button("Add goal"));

    await waitFor(() => expect(texts("field-error", dialog)).toEqual(errors));
    expect(posts()).toEqual([]);
    expect(screen.queryByRole("dialog", { name: "Add goal" })).not.toBeNull();
  });

  it("keeps what was typed when the server refuses, and starts empty the next time", async () => {
    const { user, server, dialog, posts } = await openAddGoal();
    const refusal: ApiError = {
      error: "Some of what was sent isn't valid.",
      code: "invalid_input",
    };
    server.answers["POST /api/goals"] = Response.json(refusal, { status: 400 });
    await user.type(field("Title"), "Read 12 books");
    await user.type(field("Why (optional)"), "To read more.");
    await pickMarch28(user);
    await user.click(button("Add goal"));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(posts()).toHaveLength(1);
    expect(field("Title")).toHaveProperty("value", "Read 12 books");
    expect(field("Why (optional)")).toHaveProperty("value", "To read more.");
    expect(button(march28)).toBeTruthy();

    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(button("Add goal"));
    await screen.findByRole("dialog", { name: "Add goal" });
    expect(field("Title")).toHaveProperty("value", "");
    expect(field("Why (optional)")).toHaveProperty("value", "");
    expect(button(noDay)).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("makes way for the unreachable screen, and is back with what was typed", async () => {
    const { user, server } = await openAddGoal();
    server.answers["POST /api/goals"] = new TypeError("Failed to fetch");
    await user.type(field("Title"), "Read 12 books");
    await pickMarch28(user);
    await user.click(button("Add goal"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(button("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Add goal" });
    expect(field("Title")).toHaveProperty("value", "Read 12 books");
    expect(button(march28)).toBeTruthy();
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this goal may already be saved. Check the list before you add it again.",
    );
  });

  it("stays on the screen while the dialog holds something typed", async () => {
    const { user, router } = await openAddGoal();
    await user.type(field("Title"), "Read 12 books");

    // Not awaited, since a blocked navigation may never settle.
    void router.navigate({ to: "/settings" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/goals");
    expect(field("Title")).toHaveProperty("value", "Read 12 books");

    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    void router.navigate({ to: "/settings" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/settings"));
  });
});

type User = ReturnType<typeof userEvent.setup>;

const half = goal({ id: 5, title: "Run a half marathon" });
const office = goal({
  id: 1,
  title: "Set up the home office",
  progress: { finished: 0, total: 0 },
  pace: null,
});
const goalPicker = () => screen.getByRole("combobox", { name: "Goal" });

/** Opens the Goals screen, then the dialog that adds a deliverable to the second of its two active goals. */
async function openAddDeliverable() {
  const app = await openGoals([half, office, passport]);
  const user = userEvent.setup();
  const open = async () => {
    const card = all("card", grid())[1] as HTMLElement;
    await user.click(within(card).getByRole("button", { name: "Add deliverable" }));
    return screen.findByRole("dialog", { name: "Add deliverable" });
  };
  const posts = () => app.server.requests.filter(({ method }) => method === "POST");
  return { ...app, user, open, dialog: await open(), posts };
}

/** Picks a day of March 2027, the month that an empty date picker opens at, such as "Sun 28 Mar". */
async function pickDay(user: User, label: string, day: string) {
  await user.click(button(`${label}, Pick a day`));
  await user.click(await screen.findByRole("button", { name: day }));
  await screen.findByRole("button", { name: `${label}, ${day}` });
}

/** Opens the list of goals by keyboard, and gives its options once the picked one has the focus. */
async function openGoalPicker(user: User) {
  const picked = goalPicker().textContent ?? "";
  await user.click(field("Title"));
  await user.tab();
  await user.keyboard("{Enter}");
  const option = await screen.findByRole("option", { name: picked });
  await waitFor(() => expect(document.activeElement).toBe(option));
  return screen.getAllByRole("option").map(({ textContent }) => textContent);
}

describe("adding a deliverable", () => {
  it.each([
    { name: "no notes", typed: "", notes: null },
    { name: "notes", typed: " Measure first. ", notes: "Measure first." },
  ])("waits for the answer, then shows it under its goal, with $name", async (row) => {
    const { user, server, dialog, posts } = await openAddDeliverable();
    const sent = {
      title: "Build the desk",
      goalId: 1,
      startDate: "2027-03-10",
      dueDate: "2027-03-29",
      notes: row.notes,
    };
    const added = deliverable({ id: 50, ...sent, dueAfterGoalTarget: true });
    const detail: DeliverableDetail = { ...added, dateChanges: [], tasks: [] };
    let answer = () => {};
    server.answers["POST /api/deliverables"] = () =>
      new Promise((resolve) => {
        answer = () => {
          const progress = { finished: 0, total: 1 };
          server.answers["/api/goals"] = [half, { ...office, progress, pace: "on_pace" }, passport];
          server.answers["/api/deliverables"] = [added];
          resolve(Response.json(detail, { status: 201 }));
        };
      });

    expect(texts("field-label", dialog)).toEqual([
      "Title",
      "Goal",
      "Start date",
      "Due date",
      "Notes (optional)",
    ]);
    expect(goalPicker().textContent).toBe("Set up the home office");
    expect(await openGoalPicker(user)).toEqual(["Run a half marathon", "Set up the home office"]);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    await user.type(field("Title"), "  Build the desk ");
    await pickDay(user, "Start date", "Wed 10 Mar");
    await pickDay(user, "Due date", "Mon 29 Mar");
    if (row.typed) {
      await user.type(field("Notes (optional)"), row.typed);
    }
    await user.click(button("Add deliverable"));

    await waitFor(() => expect(button("Add deliverable")).toHaveProperty("disabled", true));
    // What is changed now would be lost when the answer closes the dialog.
    for (const control of [
      field("Title"),
      goalPicker(),
      button("Start date, Wed 10 Mar"),
      button("Due date, Mon 29 Mar"),
      field("Notes (optional)"),
    ]) {
      expect(control).toHaveProperty("disabled", true);
    }

    answer();
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const card = all("card", grid())[1] as HTMLElement;
    expect(links(card)).toEqual([
      ["Set up the home office", "/goals/1"],
      ["Build the desk", "/deliverables/50"],
    ]);
    expect(texts("list-row-detail", card)).toEqual([
      "10 to 29 Mar · Due after the goal's target date",
    ]);
    expect(texts("progress-bar-count", card)).toEqual(["0 of 1"]);
    expect(statuses(card)).toEqual(["On pace", "In progress"]);
    expect(posts().map(({ path, body }) => [path, body])).toEqual([["/api/deliverables", sent]]);
  });

  it.each([
    {
      name: "nothing filled in",
      title: "",
      start: "",
      due: "",
      errors: ["Enter a title.", "Pick a start date.", "Pick a due date."],
    },
    {
      name: "a title of only spaces",
      title: "   ",
      start: "Wed 10 Mar",
      due: "Wed 10 Mar",
      errors: ["Enter a title."],
    },
    {
      name: "no start date",
      title: "Build the desk",
      start: "",
      due: "Wed 10 Mar",
      errors: ["Pick a start date."],
    },
    {
      name: "no due date",
      title: "Build the desk",
      start: "Wed 10 Mar",
      due: "",
      errors: ["Pick a due date."],
    },
    {
      name: "a due date before the start",
      title: "Build the desk",
      start: "Thu 11 Mar",
      due: "Wed 10 Mar",
      errors: ["The due date can't be before the start date."],
    },
  ])("says what is wrong and sends nothing, with $name", async ({ title, start, due, errors }) => {
    const { user, dialog, posts } = await openAddDeliverable();
    if (title) {
      await user.type(field("Title"), title);
    }
    if (start) {
      await pickDay(user, "Start date", start);
    }
    if (due) {
      await pickDay(user, "Due date", due);
    }
    expect(texts("field-error", dialog)).toEqual([]);

    await user.click(button("Add deliverable"));

    await waitFor(() => expect(texts("field-error", dialog)).toEqual(errors));
    expect(posts()).toEqual([]);
    expect(screen.queryByRole("dialog", { name: "Add deliverable" })).not.toBeNull();
  });

  it("keeps what was typed when the server refuses, and starts empty the next time", async () => {
    const { user, server, open, dialog, posts } = await openAddDeliverable();
    const refusal: ApiError = {
      error: "Some of what was sent isn't valid.",
      code: "invalid_input",
    };
    server.answers["POST /api/deliverables"] = Response.json(refusal, { status: 400 });
    await openGoalPicker(user);
    await user.keyboard("{ArrowUp}");
    const other = screen.getByRole("option", { name: "Run a half marathon" });
    await waitFor(() => expect(document.activeElement).toBe(other));
    await user.keyboard("{Enter}");
    await waitFor(() => expect(goalPicker().textContent).toBe("Run a half marathon"));
    await user.type(field("Title"), "Buy race shoes");
    await pickDay(user, "Start date", "Wed 10 Mar");
    await pickDay(user, "Due date", "Sun 28 Mar");
    await user.type(field("Notes (optional)"), "Try two sizes.");
    await user.click(button("Add deliverable"));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(posts().map(({ body }) => body)).toEqual([expect.objectContaining({ goalId: 5 })]);
    expect(field("Title")).toHaveProperty("value", "Buy race shoes");
    expect(goalPicker().textContent).toBe("Run a half marathon");
    expect(button("Start date, Wed 10 Mar")).toBeTruthy();
    expect(button("Due date, Sun 28 Mar")).toBeTruthy();
    expect(field("Notes (optional)")).toHaveProperty("value", "Try two sizes.");

    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await open();
    expect(field("Title")).toHaveProperty("value", "");
    expect(goalPicker().textContent).toBe("Set up the home office");
    expect(button("Start date, Pick a day")).toBeTruthy();
    expect(button("Due date, Pick a day")).toBeTruthy();
    expect(field("Notes (optional)")).toHaveProperty("value", "");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("makes way for the unreachable screen, and is back with what was typed", async () => {
    const { user, server } = await openAddDeliverable();
    server.answers["POST /api/deliverables"] = new TypeError("Failed to fetch");
    await user.type(field("Title"), "Build the desk");
    await pickDay(user, "Start date", "Wed 10 Mar");
    await pickDay(user, "Due date", "Sun 28 Mar");
    await user.click(button("Add deliverable"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await user.click(button("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Add deliverable" });
    expect(field("Title")).toHaveProperty("value", "Build the desk");
    expect(button("Due date, Sun 28 Mar")).toBeTruthy();
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this deliverable may already be saved. Check the list before you add it again.",
    );
  });
});

const marathon = goal({
  id: 5,
  title: "Run a half marathon",
  why: "To see if I can train for months.",
});
const spanish = goal({ id: 9, title: "Pass the Spanish B1 exam" });

const detailOf = (own: GoalWithStatus): GoalDetail => ({
  ...own,
  deliverables: [],
  dateChanges: [],
});
const dropped = (own: GoalWithStatus): GoalWithStatus => ({
  ...own,
  status: "dropped",
  droppedAt: "2027-03-10T09:00:00.000Z",
});
const refusal: ApiError = { error: "Something went wrong on the server.", code: "internal" };

/** The card with this title. */
function cardOf(title: string): HTMLElement {
  const card = all("card").find((card) => within(card).queryByRole("heading", { name: title }));
  if (!card) {
    throw new Error(`no card with the title ${title}`);
  }
  return card;
}

/** A made-up snapshot of the week that starts on this Monday, with no tasks in it. */
function weekOf(
  monday: Day,
  isFrozen: boolean,
  deliverablesSlipped: WeeklySnapshot["content"]["deliverablesSlipped"] = [],
): WeeklySnapshot {
  const week = periodOf("weekly", monday);
  return {
    kind: "weekly",
    periodStart: monday,
    isFrozen,
    freezesAt: periodFreezesAt(week).toISOString(),
    content: {
      counts: { planned: 0, done: 0, deliverablesFinished: 0 },
      days: daysIn(week).map((day) => ({ day, planned: 0, done: 0 })),
      deliverablesFinished: [],
      deliverablesMovedForward: [],
      deliverablesSlipped,
    },
    work: null,
  };
}

const menuOf = (title: string) => `Open the menu for ${title}`;

/** Opens the Goals screen, with ways to pick from a goal's or a deliverable's menu and to see what was written. */
async function openWithMenus(goals: GoalWithStatus[], deliverables: DeliverableWithState[] = []) {
  const app = await openGoals(goals, deliverables);
  const user = userEvent.setup();
  // Another screen has read a day's tasks, which deleting a goal or a deliverable makes out of date.
  const tasksKey = taskQueries.day("2027-03-10").queryKey;
  app.queryClient.setQueryData(tasksKey, []);
  const pick = async (title: string, item: string) => {
    await user.click(await screen.findByRole("button", { name: menuOf(title) }));
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };
  return {
    ...app,
    user,
    pick,
    editDeliverable: async (title: string) => {
      await pick(title, "Edit deliverable");
      return screen.findByRole("dialog", { name: "Edit deliverable" });
    },
    askToDeleteDeliverable: async (title: string) => {
      await pick(title, "Delete deliverable");
      return screen.findByRole("alertdialog", { name: "Delete this deliverable?" });
    },
    edit: async (title: string) => {
      await pick(title, "Edit goal");
      return screen.findByRole("dialog", { name: "Edit goal" });
    },
    askToDrop: async (title: string) => {
      await pick(title, "Drop goal");
      return screen.findByRole("alertdialog", { name: "Drop this goal?" });
    },
    askToDelete: async (title: string) => {
      await pick(title, "Delete goal");
      return screen.findByRole("alertdialog", { name: "Delete this goal?" });
    },
    tasksAreStale: () => app.queryClient.getQueryState(tasksKey)?.isInvalidated,
    /** How often the screen has asked for the deliverables. Once is the first load. */
    deliverableReads: () =>
      app.server.requests.filter(({ path }) => path === "/api/deliverables").length,
    writes: () =>
      app.server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path, body }) => [`${method} ${path}`, body]),
  };
}

describe("a goal's menu", () => {
  it.each([
    {
      status: "active" as const,
      card: marathon.title,
      offers: ["Edit goal", "Drop goal", "Delete goal"],
    },
    { status: "achieved" as const, card: "Achieved", offers: ["Edit goal", "Delete goal"] },
    { status: "missed" as const, card: "Missed", offers: ["Edit goal", "Delete goal"] },
    { status: "dropped" as const, card: "Dropped", offers: ["Edit goal", "Delete goal"] },
  ])("has $offers for a goal that is $status", async ({ status, card, offers }) => {
    const { user } = await openWithMenus([{ ...marathon, status }]);

    expect(all("menu")).toHaveLength(1);
    await user.click(
      within(cardOf(card)).getByRole("button", { name: "Open the menu for Run a half marathon" }),
    );
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => [item.textContent, item.querySelectorAll("svg").length])).toEqual(
      offers.map((label) => [label, 1]),
    );
  });
});

describe("editing a goal", () => {
  type User = ReturnType<typeof userEvent.setup>;
  const pickDay =
    (day: string, from = march28) =>
    async (user: User) => {
      await user.click(button(from));
      await user.click(await screen.findByRole("button", { name: day }));
      await screen.findByRole("button", { name: `Target date, ${day}` });
    };

  it.each([
    {
      name: "a new target date",
      start: marathon,
      change: pickDay("Wed 31 Mar"),
      sent: { targetDate: "2027-03-31" },
      answer: {},
      shown: ["by 31 Mar", "To see if I can train for months."],
    },
    {
      name: "an emptied why",
      start: marathon,
      change: (user: User) => user.clear(field("Why (optional)")),
      sent: { why: null },
      answer: {},
      shown: ["by 28 Mar"],
    },
    {
      name: "a date before today",
      start: marathon,
      change: pickDay("Mon 1 Mar"),
      sent: { targetDate: "2027-03-01" },
      answer: { status: "missed" as const },
      shown: undefined,
    },
    {
      name: "a later date for a missed goal, which is then active",
      start: { ...marathon, targetDate: "2027-03-01", status: "missed" as const },
      change: pickDay("Wed 31 Mar", "Target date, Mon 1 Mar"),
      sent: { targetDate: "2027-03-31" },
      answer: { status: "active" as const },
      shown: ["by 31 Mar", "To see if I can train for months."],
    },
  ])("starts from the goal, saves and shows the change, with $name", async (row) => {
    const { user, server, edit, writes, deliverableReads } = await openWithMenus([row.start, book]);
    const edited = { ...row.start, ...row.sent, ...row.answer };
    server.answers["PATCH /api/goals/5"] = () => {
      server.answers["/api/goals"] = [edited, book];
      return detailOf(edited);
    };

    await edit(marathon.title);
    expect(field("Title")).toHaveProperty("value", marathon.title);
    expect(field("Why (optional)")).toHaveProperty("value", marathon.why);
    await row.change(user);
    await user.click(button("Save goal"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    const { title } = marathon;
    // Only what was changed, since the list may be older than what the server has.
    expect(writes()).toEqual([["PATCH /api/goals/5", row.sent]]);
    expect(deliverableReads()).toBe(2);
    if (row.shown) {
      const card = cardOf(title);
      expect([...texts("card-caption", card), ...texts("card-note", card)]).toEqual(row.shown);
    } else {
      expect(links(grid())).toEqual([[book.title, "/goals/7"]]);
      expect(links(cardOf("Missed"))).toEqual([[title, "/goals/5"]]);
    }
  });

  it("checks the fields, and keeps what was typed when the server refuses", async () => {
    const { user, server, edit, writes } = await openWithMenus([marathon]);
    server.answers["PATCH /api/goals/5"] = Response.json(refusal, { status: 400 });
    const dialog = await edit(marathon.title);

    await user.clear(field("Title"));
    await user.click(button("Save goal"));
    await waitFor(() => expect(texts("field-error", dialog)).toEqual(["Enter a title."]));
    expect(writes()).toEqual([]);

    await user.type(field("Title"), "Run a marathon");
    await user.click(button("Save goal"));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(writes()).toHaveLength(1);
    expect(field("Title")).toHaveProperty("value", "Run a marathon");
  });
});

describe("dropping a goal", () => {
  it("asks first, and moves the goal to Dropped only once that is confirmed", async () => {
    const { user, server, askToDrop, writes, deliverableReads } = await openWithMenus([
      book,
      spanish,
    ]);
    server.answers["POST /api/goals/9/drop"] = () => {
      server.answers["/api/goals"] = [book, dropped(spanish)];
      return detailOf(dropped(spanish));
    };

    const question = await askToDrop(spanish.title);
    expect(texts("confirmation-text", question)).toEqual([
      "Pass the Spanish B1 exam leaves the active list and stays in the records as dropped.",
    ]);
    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(links(grid())).toEqual([
      [book.title, "/goals/7"],
      [spanish.title, "/goals/9"],
    ]);

    await askToDrop(spanish.title);
    expect(writes()).toEqual([]);
    await user.click(button("Drop goal"));

    await waitFor(() => expect(links(grid())).toEqual([[book.title, "/goals/7"]]));
    expect(links(cardOf("Dropped"))).toEqual([[spanish.title, "/goals/9"]]);
    expect(writes()).toEqual([["POST /api/goals/9/drop", undefined]]);
    expect(deliverableReads()).toBe(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says that a drop was refused when another was confirmed meanwhile", async () => {
    const { user, server, askToDrop } = await openWithMenus([book, spanish]);
    let refuse = () => {};
    server.answers["POST /api/goals/9/drop"] = () =>
      new Promise((resolve) => {
        refuse = () => resolve(Response.json(refusal, { status: 500 }));
      });
    server.answers["POST /api/goals/7/drop"] = () => {
      server.answers["/api/goals"] = [dropped(book), spanish];
      return detailOf(dropped(book));
    };

    await askToDrop(spanish.title);
    await user.click(button("Drop goal"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await askToDrop(book.title);
    await user.click(button("Drop goal"));
    await waitFor(() => expect(links(grid())).toEqual([[spanish.title, "/goals/9"]]));
    expect(screen.queryByRole("alert")).toBeNull();

    refuse();
    expect((await screen.findByRole("alert")).textContent).toBe(refusal.error);
  });
});

describe("deleting a goal", () => {
  /** The paragraphs of a confirmation. */
  const paragraphs = (question: HTMLElement) =>
    all("confirmation-text", question).flatMap((text) =>
      [...text.querySelectorAll("p")].map((paragraph) => paragraph.textContent),
    );
  const buttons = (question: HTMLElement) =>
    within(question)
      .getAllByRole("button")
      .map((element) => element.textContent);

  it.each([
    {
      total: 5,
      goes: "Run a half marathon and its 5 deliverables will be deleted. Their tasks stay as standalone tasks.",
    },
    {
      total: 1,
      goes: "Run a half marathon and its 1 deliverable will be deleted. Its tasks stay as standalone tasks.",
    },
    { total: 0, goes: "Run a half marathon will be deleted." },
  ])("says what goes with it, with $total deliverables", async ({ total, goes }) => {
    const { askToDelete } = await openWithMenus([
      { ...marathon, progress: { finished: 0, total } },
    ]);

    const question = await askToDelete(marathon.title);
    expect(paragraphs(question)).toEqual([
      goes,
      "To keep the goal in the records, drop it instead.",
    ]);
  });

  it("asks first, and deletes the goal only once that is confirmed", async () => {
    const app = await openWithMenus([book, spanish]);
    const { user, server, askToDelete, writes } = app;
    server.answers["DELETE /api/goals/9"] = () => {
      server.answers["/api/goals"] = [book];
      return 204;
    };

    await askToDelete(spanish.title);
    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(links(grid())).toEqual([
      [book.title, "/goals/7"],
      [spanish.title, "/goals/9"],
    ]);

    await askToDelete(spanish.title);
    expect(writes()).toEqual([]);
    await user.click(button("Delete goal"));

    await waitFor(() => expect(links(grid())).toEqual([[book.title, "/goals/7"]]));
    expect(groupsAfter(grid())).toEqual([]);
    expect(writes()).toEqual([["DELETE /api/goals/9", undefined]]);
    expect(app.deliverableReads()).toBe(2);
    // Their tasks have no deliverable any more.
    expect(app.tasksAreStale()).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("can drop an active goal instead, at once", async () => {
    const { user, server, askToDelete, writes } = await openWithMenus([book, spanish]);
    server.answers["POST /api/goals/9/drop"] = () => {
      server.answers["/api/goals"] = [book, dropped(spanish)];
      return detailOf(dropped(spanish));
    };

    const question = await askToDelete(spanish.title);
    expect(buttons(question)).toEqual(["Cancel", "Drop goal", "Delete goal"]);
    await user.click(button("Drop goal"));

    await waitFor(() => expect(links(cardOf("Dropped"))).toEqual([[spanish.title, "/goals/9"]]));
    expect(links(grid())).toEqual([[book.title, "/goals/7"]]);
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(writes()).toEqual([["POST /api/goals/9/drop", undefined]]);
  });

  it.each([
    { status: "achieved" as const },
    { status: "missed" as const },
    { status: "dropped" as const },
  ])("doesn't offer to drop a goal that is $status", async ({ status }) => {
    const { user, server, askToDelete, writes } = await openWithMenus([
      book,
      { ...spanish, status },
    ]);
    server.answers["DELETE /api/goals/9"] = () => {
      server.answers["/api/goals"] = [book];
      return 204;
    };

    const question = await askToDelete(spanish.title);
    expect(buttons(question)).toEqual(["Cancel", "Delete goal"]);
    expect(paragraphs(question)).toEqual([
      "Pass the Spanish B1 exam and its 5 deliverables will be deleted. Their tasks stay as standalone tasks.",
    ]);
    await user.click(button("Delete goal"));

    await waitFor(() => expect(groupsAfter(grid())).toEqual([]));
    expect(writes()).toEqual([["DELETE /api/goals/9", undefined]]);
  });
});

describe("a drop or a delete that the server refused", () => {
  const stays = { name: "still in the list", status: 500, body: refusal, left: [book, spanish] };
  const goes = {
    name: "gone from the list",
    status: 404,
    body: { error: "There is no goal with that number.", code: "not_found" },
    left: [book],
  };

  it.each([
    { item: "Drop goal", request: "POST /api/goals/9/drop", ...stays },
    { item: "Drop goal", request: "POST /api/goals/9/drop", ...goes },
    { item: "Delete goal", request: "DELETE /api/goals/9", ...stays },
    { item: "Delete goal", request: "DELETE /api/goals/9", ...goes },
  ])("says above the goals why, after $item with the goal $name", async (row) => {
    const { user, server, askToDrop, askToDelete, edit } = await openWithMenus([book, spanish]);
    server.answers[row.request] = () => {
      server.answers["/api/goals"] = row.left;
      return Response.json(row.body, { status: row.status });
    };
    await (row.item === "Drop goal" ? askToDrop : askToDelete)(spanish.title);
    await user.click(button(row.item));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.body.error);
    expect(alert.compareDocumentPosition(grid()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(all("card", grid())).toHaveLength(row.left.length);

    server.answers["PATCH /api/goals/7"] = detailOf(book);
    await edit(book.title);
    await user.click(button("Save goal"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a question about a goal", () => {
  it.each([
    { item: "Drop goal", title: "Drop this goal?" },
    { item: "Delete goal", title: "Delete this goal?" },
  ])("makes way for the unreachable screen, after $item", async ({ item, title }) => {
    const { user, connection, askToDrop, askToDelete } = await openWithMenus([spanish]);
    await (item === "Drop goal" ? askToDrop : askToDelete)(spanish.title);

    act(() => connection.set(false));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    await user.click(button("Try again"));
    await screen.findByRole("alertdialog", { name: title });
  });
});

const race = deliverable({
  id: 33,
  goalId: 5,
  title: "Run a 15 km race",
  startDate: "2027-03-15",
  dueDate: "2027-03-21",
  notes: "Sign up first.",
  state: "upcoming",
});
const tenMiles = deliverable({
  id: 21,
  goalId: 5,
  title: "Complete a 10-mile run",
  startDate: "2027-03-01",
  dueDate: "2027-03-14",
});
const deliverableDetail = (own: DeliverableWithState): DeliverableDetail => ({
  ...own,
  dateChanges: [],
  tasks: [],
});

/** Changes a day that is picked already to another of the same month. */
async function changeDay(user: User, label: string, from: string, to: string) {
  await user.click(button(`${label}, ${from}`));
  await user.click(await screen.findByRole("button", { name: to }));
  await screen.findByRole("button", { name: `${label}, ${to}` });
}

describe("a deliverable's menu", () => {
  it("ends each row, after the state, with Edit deliverable and Delete deliverable", async () => {
    const finished = { state: "finished", finishedOn: "2027-03-09" } as const;
    const { user } = await openWithMenus([marathon], [{ ...tenMiles, ...finished }, race]);

    const ends = all("list-row-after", grid()).map((end) =>
      [...end.children].map((part) => part.getAttribute("aria-label") ?? part.textContent),
    );
    expect(ends).toEqual([
      ["Finished 9 Mar", "Open the menu for Complete a 10-mile run"],
      ["Upcoming", "Open the menu for Run a 15 km race"],
    ]);
    await user.click(button("Open the menu for Run a 15 km race"));
    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => [item.textContent, item.querySelectorAll("svg").length])).toEqual([
      ["Edit deliverable", 1],
      ["Delete deliverable", 1],
    ]);
  });
});

describe("editing a deliverable", () => {
  const counted = (own: GoalWithStatus, total: number) => ({
    ...own,
    progress: { finished: 3, total },
  });

  it.each([
    {
      name: "a new due date",
      change: (user: User) => changeDay(user, "Due date", "Sun 21 Mar", "Sun 28 Mar"),
      sent: { dueDate: "2027-03-28" },
      totals: [5, 5],
      rows: [[["Run a 15 km race", "15 to 28 Mar"]], []],
    },
    {
      name: "a new title and start date",
      change: async (user: User) => {
        await user.clear(field("Title"));
        await user.type(field("Title"), "Run a 12 km race");
        await changeDay(user, "Start date", "Mon 15 Mar", "Tue 16 Mar");
      },
      sent: { title: "Run a 12 km race", startDate: "2027-03-16" },
      totals: [5, 5],
      rows: [[["Run a 12 km race", "16 to 21 Mar"]], []],
    },
    {
      name: "emptied notes",
      change: (user: User) => user.clear(field("Notes (optional)")),
      sent: { notes: null },
      totals: [5, 5],
      rows: [[["Run a 15 km race", "15 to 21 Mar"]], []],
    },
    {
      name: "another goal",
      change: async (user: User) => {
        expect(await openGoalPicker(user)).toEqual([marathon.title, spanish.title]);
        await user.keyboard("{ArrowDown}");
        const other = screen.getByRole("option", { name: spanish.title });
        await waitFor(() => expect(document.activeElement).toBe(other));
        await user.keyboard("{Enter}");
        await waitFor(() => expect(goalPicker().textContent).toBe(spanish.title));
      },
      sent: { goalId: 9 },
      totals: [4, 6],
      rows: [[], [["Run a 15 km race", "15 to 21 Mar"]]],
    },
  ])("starts from how it is, saves and shows the change, with $name", async (row) => {
    const { user, server, editDeliverable, writes } = await openWithMenus(
      [marathon, spanish],
      [race],
    );
    const edited = { ...race, ...row.sent };
    const [ofMarathon = 0, ofSpanish = 0] = row.totals;
    server.answers["PATCH /api/deliverables/33"] = () => {
      server.answers["/api/goals"] = [counted(marathon, ofMarathon), counted(spanish, ofSpanish)];
      server.answers["/api/deliverables"] = [edited];
      return deliverableDetail(edited);
    };

    await editDeliverable(race.title);
    expect(field("Title")).toHaveProperty("value", race.title);
    expect(goalPicker().textContent).toBe(marathon.title);
    expect(button("Start date, Mon 15 Mar")).toBeTruthy();
    expect(button("Due date, Sun 21 Mar")).toBeTruthy();
    expect(field("Notes (optional)")).toHaveProperty("value", race.notes);
    await row.change(user);
    await user.click(button("Save deliverable"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    // Only what was changed, since the list may be older than what the server has.
    expect(writes()).toEqual([["PATCH /api/deliverables/33", row.sent]]);
    const cards = [cardOf(marathon.title), cardOf(spanish.title)];
    expect(
      cards.map((card) =>
        all("list-row", card).map((shown) => [
          ...texts("list-row-title", shown),
          ...texts("list-row-detail", shown),
        ]),
      ),
    ).toEqual(row.rows);
    expect(cards.flatMap((card) => texts("progress-bar-count", card))).toEqual(
      row.totals.map((total) => `3 of ${total}`),
    );

    await editDeliverable(edited.title);
    expect(field("Notes (optional)")).toHaveProperty("value", edited.notes ?? "");
  });

  it("shows a moved due date in the current week, which was open just before", async () => {
    const { user, server, router, editDeliverable } = await openWithMenus([marathon], [race]);
    const path = "/api/snapshots/weekly/2027-03-08";
    server.answers[path] = weekOf("2027-03-08", false);
    const moved = { ...race, dueDate: "2027-03-28" };
    server.answers["PATCH /api/deliverables/33"] = () => {
      server.answers["/api/deliverables"] = [moved];
      server.answers[path] = weekOf("2027-03-08", false, [
        {
          id: race.id,
          title: race.title,
          dueDateMoved: { from: race.dueDate, to: moved.dueDate },
          becameOverdueOn: null,
        },
      ]);
      return deliverableDetail(moved);
    };
    const openWeek = () =>
      act(() => router.navigate({ to: "/snapshots", search: { kind: "weekly" } }));

    await openWeek();
    await screen.findByText("– No deliverables slipped");
    await act(() => router.navigate({ to: "/goals" }));
    await editDeliverable(race.title);
    await changeDay(user, "Due date", "Sun 21 Mar", "Sun 28 Mar");
    await user.click(button("Save deliverable"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());

    await openWeek();
    expect((await screen.findByText("+7 days")).parentElement?.textContent).toBe(
      "Due 21 Mar to 28 Mar +7 days",
    );
  });

  it("checks the fields, and keeps what was typed when the server refuses", async () => {
    const { user, server, editDeliverable, writes } = await openWithMenus([marathon], [race]);
    server.answers["PATCH /api/deliverables/33"] = Response.json(refusal, { status: 500 });
    const dialog = await editDeliverable(race.title);

    await user.clear(field("Title"));
    await changeDay(user, "Due date", "Sun 21 Mar", "Sun 14 Mar");
    await user.click(button("Save deliverable"));
    await waitFor(() =>
      expect(texts("field-error", dialog)).toEqual([
        "Enter a title.",
        "The due date can't be before the start date.",
      ]),
    );
    expect(writes()).toEqual([]);

    await user.type(field("Title"), "Run a 12 km race");
    await changeDay(user, "Due date", "Sun 14 Mar", "Sat 20 Mar");
    await user.click(button("Save deliverable"));
    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(writes()).toHaveLength(1);
    expect(field("Title")).toHaveProperty("value", "Run a 12 km race");
    expect(button("Due date, Sat 20 Mar")).toBeTruthy();
  });
});

describe("deleting a deliverable", () => {
  it.each([
    {
      name: "a goal that stays active",
      after: { progress: { finished: 3, total: 4 } },
      shown: () => texts("progress-bar-count", cardOf(marathon.title)),
      expected: ["3 of 4"],
    },
    {
      name: "a goal that is then achieved",
      after: {
        status: "achieved" as const,
        achievedOn: "2027-03-10",
        pace: null,
        progress: { finished: 4, total: 4 },
      },
      shown: () => [
        ...texts("list-row-title", cardOf("Achieved")),
        ...texts("list-row-detail", cardOf("Achieved")),
      ],
      expected: [marathon.title, "by 28 Mar · 4 of 4"],
    },
  ])("asks first, and deletes only once that is confirmed, from $name", async (row) => {
    const app = await openWithMenus([marathon, spanish], [tenMiles]);
    const { server, user, askToDeleteDeliverable, writes } = app;
    server.answers["DELETE /api/deliverables/21"] = () => {
      server.answers["/api/goals"] = [{ ...marathon, ...row.after }, spanish];
      server.answers["/api/deliverables"] = [];
      return 204;
    };

    const question = await askToDeleteDeliverable(tenMiles.title);
    expect(texts("confirmation-text", question)).toEqual([
      "Complete a 10-mile run will be deleted. Its tasks stay as standalone tasks.",
    ]);
    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(texts("list-row-title", cardOf(marathon.title))).toEqual([tenMiles.title]);

    await askToDeleteDeliverable(tenMiles.title);
    expect(writes()).toEqual([]);
    await user.click(button("Delete deliverable"));

    await waitFor(() => expect(screen.queryByText(tenMiles.title)).toBeNull());
    await waitFor(() => expect(row.shown()).toEqual(row.expected));
    expect(writes()).toEqual([["DELETE /api/deliverables/21", undefined]]);
    // Its tasks have no deliverable any more.
    expect(app.tasksAreStale()).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why each was refused when two waited at once", async () => {
    const { user, server, askToDeleteDeliverable } = await openWithMenus(
      [marathon],
      [tenMiles, race],
    );
    const gone: ApiError = {
      error: "There is no deliverable with that number.",
      code: "not_found",
    };
    const refuse: (() => void)[] = [];
    const waitThen = (body: ApiError, status: number) => () =>
      new Promise((resolve) => {
        refuse.push(() => resolve(Response.json(body, { status })));
      });
    server.answers["DELETE /api/deliverables/21"] = waitThen(refusal, 500);
    server.answers["DELETE /api/deliverables/33"] = waitThen(gone, 404);

    for (const { title } of [tenMiles, race]) {
      await askToDeleteDeliverable(title);
      await user.click(button("Delete deliverable"));
      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    }
    expect(refuse).toHaveLength(2);
    for (const answer of refuse) {
      answer();
    }

    await waitFor(() =>
      expect(
        screen
          .getAllByRole("alert")
          .map(({ textContent }) => textContent)
          .sort(),
      ).toEqual([refusal.error, gone.error]),
    );
  });

  it.each([
    { name: "still in the list", status: 500, body: refusal, left: [tenMiles, race] },
    {
      name: "gone from the list",
      status: 404,
      body: { error: "There is no deliverable with that number.", code: "not_found" },
      left: [race],
    },
  ])("says above the goals why the server refused, with the deliverable $name", async (row) => {
    const { user, server, askToDeleteDeliverable, editDeliverable } = await openWithMenus(
      [marathon],
      [tenMiles, race],
    );
    server.answers["DELETE /api/deliverables/21"] = () => {
      server.answers["/api/deliverables"] = row.left;
      return Response.json(row.body, { status: row.status });
    };
    await askToDeleteDeliverable(tenMiles.title);
    await user.click(button("Delete deliverable"));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.body.error);
    expect(alert.compareDocumentPosition(grid()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(texts("list-row-title", grid())).toEqual(row.left.map(({ title }) => title));

    server.answers["PATCH /api/deliverables/33"] = deliverableDetail(race);
    await editDeliverable(race.title);
    await user.click(button("Save deliverable"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("a change that got no answer", () => {
  it.each([
    {
      of: race.title,
      item: "Edit deliverable",
      send: "Save deliverable",
      request: "PATCH /api/deliverables/33",
      says: "The server didn't answer, so this change may already be saved. You can save it again.",
    },
    {
      of: race.title,
      item: "Delete deliverable",
      send: "Delete deliverable",
      request: "DELETE /api/deliverables/33",
      says: "The server didn't answer, so the deliverable may already be deleted. Check the list before you delete it again.",
    },
    {
      of: marathon.title,
      item: "Edit goal",
      send: "Save goal",
      request: "PATCH /api/goals/5",
      says: "The server didn't answer, so this change may already be saved. You can save it again.",
    },
    {
      of: marathon.title,
      item: "Drop goal",
      send: "Drop goal",
      request: "POST /api/goals/5/drop",
      says: "The server didn't answer, so the goal may already be dropped. Check the list before you drop it again.",
    },
    {
      of: marathon.title,
      item: "Delete goal",
      send: "Delete goal",
      request: "DELETE /api/goals/5",
      says: "The server didn't answer, so the goal may already be deleted. Check the list before you delete it again.",
    },
  ])("says so once the server is back, after $item", async ({ of, item, send, request, says }) => {
    const { user, server, pick } = await openWithMenus([marathon], [race]);
    server.answers[request] = new TypeError("Failed to fetch");
    await pick(of, item);
    await user.click(await screen.findByRole("button", { name: send }));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    await user.click(button("Try again"));
    expect((await screen.findByRole("alert")).textContent).toBe(says);
  });

  it("is put back when John types the old title again, since it may have been saved", async () => {
    const { user, server, edit, writes } = await openWithMenus([marathon]);
    server.answers["PATCH /api/goals/5"] = new TypeError("Failed to fetch");
    await edit(marathon.title);
    await user.type(field("Title"), " again");
    await user.click(button("Save goal"));
    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });

    server.answers["PATCH /api/goals/5"] = detailOf(marathon);
    await user.click(button("Try again"));
    await screen.findByRole("dialog", { name: "Edit goal" });
    await user.clear(field("Title"));
    await user.type(field("Title"), marathon.title);
    await user.click(button("Save goal"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes().map(([, body]) => body)).toEqual([
      { title: "Run a half marathon again" },
      { title: marathon.title },
    ]);
  });
});

const shoes = deliverable({
  id: 25,
  goalId: 5,
  title: "Buy race shoes",
  startDate: "2027-02-01",
  dueDate: "2027-03-07",
  state: "overdue",
});
const taper = deliverable({
  id: 30,
  goalId: 5,
  title: "Taper and race day",
  startDate: "2027-03-08",
  dueDate: "2027-03-28",
});
const finished = (own: DeliverableWithState): DeliverableWithState => ({
  ...own,
  state: "finished",
  finishedOn: "2027-03-10",
});

/** The box of the deliverable with this title. */
const box = (name: string) => screen.getByRole("checkbox", { name });

/** Whether a deliverable's box is checked, and whether it can be pressed. */
const boxState = (name: string) => ({
  checked: box(name).getAttribute("aria-checked") === "true",
  disabled: box(name).getAttribute("aria-disabled") === "true",
});

/** What a goal's card says of its progress and pace, then the state of each of its deliverables. */
const progressOf = (title: string) => {
  const card = cardOf(title);
  return [...texts("progress-bar-count", card), ...statuses(card)];
};

/** Opens the Goals screen with the marathon and its deliverables on it, beside another active goal. */
async function openWithBoxes(deliverables: DeliverableWithState[], own: Partial<GoalWithStatus>) {
  const app = await openGoals([{ ...marathon, ...own }, book], deliverables);
  const user = userEvent.setup();
  const { answers } = app.server;
  return {
    ...app,
    user,
    press: (title: string) => user.click(box(title)),
    /** Has the server take a write, and give these lists from then on. */
    take: (
      write: string,
      after: { goal: Partial<GoalWithStatus>; deliverables: DeliverableWithState[] },
    ) => {
      answers[`POST /api/deliverables/${write}`] = () => {
        answers["/api/goals"] = [{ ...marathon, ...after.goal }, book];
        answers["/api/deliverables"] = after.deliverables;
        const id = Number.parseInt(write, 10);
        return deliverableDetail(after.deliverables.find((one) => one.id === id) ?? shoes);
      };
    },
    writes: () =>
      app.server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path, body }) => [`${method} ${path}`, body]),
  };
}

const offPace = { progress: { finished: 0, total: 2 }, pace: "off_pace" as const };
const onPace = { progress: { finished: 1, total: 2 }, pace: "on_pace" as const };

describe("finishing a deliverable and reopening it", () => {
  it("waits for the answer, then shows what the server gives, both ways", async () => {
    const { server, press, take, writes } = await openWithBoxes([shoes, taper], offPace);
    take("25/finish", { goal: onPace, deliverables: [finished(shoes), taper] });
    take("25/reopen", { goal: offPace, deliverables: [shoes, taper] });
    const answer = server.answers["POST /api/deliverables/25/finish"] as () => unknown;
    let release = () => {};
    server.answers["POST /api/deliverables/25/finish"] = () =>
      new Promise((resolve) => {
        release = () => resolve(answer());
      });

    await press(shoes.title);
    await waitFor(() => expect(boxState(shoes.title)).toEqual({ checked: false, disabled: true }));
    expect(boxState(taper.title)).toEqual({ checked: false, disabled: false });
    expect(progressOf(marathon.title)).toEqual(["0 of 2", "Off pace", "Overdue", "In progress"]);
    expect(all("toast")).toEqual([]);

    release();
    await waitFor(() => expect(boxState(shoes.title)).toEqual({ checked: true, disabled: false }));
    expect(progressOf(marathon.title)).toEqual([
      "1 of 2",
      "On pace",
      "Finished 10 Mar",
      "In progress",
    ]);
    expect(await screen.findByText("Buy race shoes finished.")).toBeTruthy();

    await press(shoes.title);
    await waitFor(() => expect(boxState(shoes.title)).toEqual({ checked: false, disabled: false }));
    expect(progressOf(marathon.title)).toEqual(["0 of 2", "Off pace", "Overdue", "In progress"]);
    expect(writes()).toEqual([
      ["POST /api/deliverables/25/finish", undefined],
      ["POST /api/deliverables/25/reopen", undefined],
    ]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("moves an achieved goal to its group, and brings it back from the toast", async () => {
    const before = { progress: { finished: 0, total: 1 }, pace: "off_pace" as const };
    const { user, press, take, writes } = await openWithBoxes([shoes], before);
    take("25/finish", {
      goal: { status: "achieved", achievedOn: "2027-03-10", progress: { finished: 1, total: 1 } },
      deliverables: [finished(shoes)],
    });
    take("25/reopen", { goal: before, deliverables: [shoes] });

    await press(shoes.title);
    await waitFor(() => expect(links(grid())).toEqual([[book.title, "/goals/7"]]));
    expect(links(cardOf("Achieved"))).toEqual([[marathon.title, "/goals/5"]]);
    await waitFor(() => expect(all("toast")).toHaveLength(1));
    const [toast] = all("toast");
    expect(toast?.querySelector("p")?.textContent).toBe("Buy race shoes finished.");

    await user.click(button("Reopen deliverable"));
    await waitFor(() => expect(groupsAfter(grid())).toEqual([]));
    expect(within(cardOf(marathon.title)).getByRole("checkbox", { name: shoes.title })).toBe(
      box(shoes.title),
    );
    await waitFor(() => expect(boxState(shoes.title)).toEqual({ checked: false, disabled: false }));
    expect(all("toast")).toEqual([]);
    expect(writes().map(([write]) => write)).toEqual([
      "POST /api/deliverables/25/finish",
      "POST /api/deliverables/25/reopen",
    ]);
  });

  it("keeps today's snapshot up to date, also when the toast is pressed on that screen", async () => {
    const { server, router, user, press, take } = await openWithBoxes([shoes, taper], offPace);
    take("25/finish", { goal: onPace, deliverables: [finished(shoes), taper] });
    take("25/reopen", { goal: offPace, deliverables: [shoes, taper] });
    server.answers["/api/snapshots/daily/2027-03-10"] = (): DailySnapshot => {
      const deliverables = server.answers["/api/deliverables"] as DeliverableWithState[];
      const done = deliverables.filter(({ finishedOn }) => finishedOn === "2027-03-10");
      return {
        kind: "daily",
        periodStart: "2027-03-10",
        isFrozen: false,
        freezesAt: freezesAt("2027-03-10").toISOString(),
        content: {
          counts: {
            planned: 0,
            done: 0,
            carriedOver: 0,
            movedByHand: 0,
            deliverablesFinished: done.length,
          },
          tasks: [],
          deliverablesFinished: done.map(({ id, title, dueDate }) => ({
            id,
            title,
            dueDate,
            goal: { id: marathon.id, title: marathon.title },
          })),
        },
      };
    };
    const finishedInSnapshot = async () =>
      within(await screen.findByRole("article")).queryByText(shoes.title) !== null;

    // Seen once before the finish, so that an answer from then is still fresh.
    await act(() => router.navigate({ to: "/snapshots" }));
    expect(await finishedInSnapshot()).toBe(false);
    await act(() => router.navigate({ to: "/goals" }));
    await screen.findByRole("heading", { level: 1, name: "Goals" });
    await press(shoes.title);
    await screen.findByRole("button", { name: "Reopen deliverable" });

    await act(() => router.navigate({ to: "/snapshots" }));
    await waitFor(async () => expect(await finishedInSnapshot()).toBe(true));
    await user.click(button("Reopen deliverable"));
    await waitFor(async () => expect(await finishedInSnapshot()).toBe(false));
  });

  it("doesn't ask again for a frozen week that was opened before", async () => {
    const { server, router, queryClient, press, take } = await openWithBoxes(
      [shoes, taper],
      offPace,
    );
    take("25/finish", { goal: onPace, deliverables: [finished(shoes), taper] });
    const path = "/api/snapshots/weekly/2027-01-04";
    server.answers[path] = weekOf("2027-01-04", true);
    const openWeek = async () => {
      const search = { kind: "weekly", period: "2027-01-06" } as const;
      await act(() => router.navigate({ to: "/snapshots", search }));
      await screen.findByRole("article");
    };

    await openWeek();
    await act(() => router.navigate({ to: "/goals" }));
    await screen.findByRole("heading", { level: 1, name: "Goals" });
    await press(shoes.title);
    await screen.findByRole("button", { name: "Reopen deliverable" });
    await openWeek();

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(server.requests.filter((request) => request.path === path)).toHaveLength(1);
  });

  const gone: ApiError = {
    error: "There is no deliverable with that number.",
    code: "not_found",
  };

  it.each([
    { name: "a finish", start: shoes, by: "box", write: "finish", left: [shoes, taper] },
    {
      name: "a reopen",
      start: finished(shoes),
      by: "box",
      write: "reopen",
      left: [finished(shoes), taper],
    },
    {
      name: "a reopen from the toast",
      start: shoes,
      by: "toast",
      write: "reopen",
      left: [finished(shoes), taper],
    },
    {
      name: "a finish of one that is gone",
      start: shoes,
      by: "box",
      write: "finish",
      left: [taper],
      body: gone,
      status: 404,
    },
  ])("says above the goals why the server refused $name", async (row) => {
    const { body = refusal, status = 500 } = row;
    const { user, server, press, take } = await openWithBoxes([row.start, taper], onPace);
    if (row.by === "toast") {
      take("25/finish", { goal: onPace, deliverables: [finished(shoes), taper] });
      await press(shoes.title);
      await screen.findByRole("button", { name: "Reopen deliverable" });
    }
    server.answers[`POST /api/deliverables/25/${row.write}`] = () => {
      server.answers["/api/deliverables"] = row.left;
      return Response.json(body, { status });
    };

    await (row.by === "toast" ? user.click(button("Reopen deliverable")) : press(row.start.title));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(body.error);
    expect(alert.compareDocumentPosition(grid()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(all("toast")).toEqual([]);
    const [left] = row.left;
    expect(screen.getAllByRole("checkbox")).toHaveLength(row.left.length);
    expect(left && boxState(left.title)).toEqual({
      checked: left?.state === "finished",
      disabled: false,
    });

    take("30/finish", { goal: onPace, deliverables: [finished(taper)] });
    await press(taper.title);
    await waitFor(() => expect(boxState(taper.title)).toEqual({ checked: true, disabled: false }));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why for each of two that were refused at once", async () => {
    const { server, press } = await openWithBoxes([shoes, taper], offPace);
    const refuse: (() => void)[] = [];
    const refuseWith = (body: ApiError, status: number) => () =>
      new Promise((resolve) => {
        refuse.push(() => resolve(Response.json(body, { status })));
      });
    server.answers["POST /api/deliverables/25/finish"] = refuseWith(refusal, 500);
    server.answers["POST /api/deliverables/30/finish"] = refuseWith(gone, 404);

    await press(shoes.title);
    await press(taper.title);
    await waitFor(() => expect(refuse).toHaveLength(2));
    expect([boxState(shoes.title).disabled, boxState(taper.title).disabled]).toEqual([true, true]);
    for (const answer of refuse) {
      answer();
    }

    await waitFor(() => expect(screen.getAllByRole("alert")).toHaveLength(2));
    const said = screen.getAllByRole("alert").map(({ textContent }) => textContent);
    expect(said.sort()).toEqual([refusal.error, gone.error].sort());
  });

  it.each([
    {
      write: "finish",
      start: shoes,
      says: "The server didn't answer, so the deliverable may already be finished. Check the list before you finish it again.",
    },
    {
      write: "reopen",
      start: finished(shoes),
      says: "The server didn't answer, so the deliverable may already be reopened. Check the list before you reopen it again.",
    },
  ])("says once the server is back that a $write got no answer", async (row) => {
    const { user, server, press } = await openWithBoxes([row.start, taper], onPace);
    server.answers[`POST /api/deliverables/25/${row.write}`] = new TypeError("Failed to fetch");

    await press(row.start.title);
    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(button("Try again"));

    expect((await screen.findByRole("alert")).textContent).toBe(row.says);
  });
});
