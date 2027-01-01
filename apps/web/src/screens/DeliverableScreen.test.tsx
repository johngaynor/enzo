import type {
  ApiError,
  DeliverableDetail,
  DeliverableWithState,
  GoalWithStatus,
  TaskWithHistory,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { goalQueries } from "../api/goals.ts";
import { taskQueries } from "../api/tasks.ts";
import { renderApp } from "../test/renderApp.tsx";

afterEach(() => {
  vi.useRealTimers();
});

const marathon: GoalWithStatus = {
  id: 5,
  title: "Run a half marathon",
  why: null,
  targetDate: "2027-03-28",
  droppedAt: null,
  achievedOn: null,
  status: "active",
  progress: { finished: 2, total: 5 },
  pace: "on_pace",
};
const spanish: GoalWithStatus = { ...marathon, id: 9, title: "Pass the Spanish B1 exam" };

/** A made-up deliverable of the marathon, in progress and with no tasks unless the test says otherwise. */
function deliverable(own: Partial<DeliverableDetail> = {}): DeliverableDetail {
  return {
    id: 34,
    goalId: 5,
    title: "Complete a 10-mile run",
    startDate: "2027-01-04",
    dueDate: "2027-02-14",
    finishedOn: null,
    notes: null,
    state: "in_progress",
    dueAfterGoalTarget: false,
    movedFrom: null,
    dateChanges: [],
    tasks: [],
    ...own,
  };
}

type OwnTask = Pick<TaskWithHistory, "id" | "title" | "day"> & Partial<TaskWithHistory>;

/** A made-up task of that deliverable, open unless the test says otherwise. */
function task(own: OwnTask): TaskWithHistory {
  return {
    deliverableId: 34,
    doneOn: null,
    position: 0,
    carryOverCount: 0,
    movedFrom: null,
    ...own,
  };
}

/** Thu 14 Jan 2027. */
const january = new Date(2027, 0, 14, 9, 0);

async function openDeliverable(
  shown: DeliverableDetail,
  tasks: TaskWithHistory[] = [],
  now: Date | (() => Date) = january,
  goals: GoalWithStatus[] = [spanish, marathon],
) {
  const app = renderApp({
    path: `/deliverables/${shown.id}`,
    now,
    answers: {
      [`/api/deliverables/${shown.id}`]: shown,
      "/api/tasks": tasks,
      "/api/goals": goals,
    },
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
  const card = all("card").find((card) =>
    within(card).queryByRole("heading", { level: 2, name: title }),
  );
  if (!card) {
    throw new Error(`no card with the title ${title}`);
  }
  return card;
}

/** Each small heading of the Tasks card, with the title and the day of each row under it. */
const groups = () =>
  within(cardOf("Tasks"))
    .queryAllByRole("heading", { level: 3 })
    .map((heading) => [
      heading.textContent,
      all("list-row", heading.nextElementSibling as HTMLElement).map((row) =>
        [...texts("list-row-title", row), ...texts("list-row-detail", row)].join(", "),
      ),
    ]);

describe("the Deliverable screen", () => {
  it.each<{ name: string; own: Partial<DeliverableDetail>; status: string; about: string[] }>([
    {
      name: "in progress, with notes",
      own: { notes: "Long run on Saturdays." },
      status: "In progress",
      about: [
        "GoalRun a half marathonStart dateMon 4 JanDue dateSun 14 FebFinished–",
        "NotesLong run on Saturdays.",
      ],
    },
    {
      name: "finished",
      own: { state: "finished", finishedOn: "2027-01-13" },
      status: "Finished",
      about: ["GoalRun a half marathonStart dateMon 4 JanDue dateSun 14 FebFinishedWed 13 Jan"],
    },
    {
      name: "due after its goal's target date, with empty notes",
      own: { dueDate: "2027-04-02", dueAfterGoalTarget: true, notes: "" },
      status: "In progress",
      about: [
        "GoalRun a half marathonStart dateMon 4 JanDue dateFri 2 AprFinished–",
        "Due after the goal's target date",
      ],
    },
    {
      name: "upcoming, and due next year",
      own: { state: "upcoming", startDate: "2027-02-01", dueDate: "2028-01-14" },
      status: "Upcoming",
      about: ["GoalRun a half marathonStart dateMon 1 FebDue dateFri 14 Jan 2028Finished–"],
    },
  ])("shows what a deliverable is that is $name", async ({ own, status, about }) => {
    const { server } = await openDeliverable(deliverable(own));

    const title = screen.getByRole("heading", { level: 1 });
    expect(title.textContent).toBe("Complete a 10-mile run");
    const eyebrow = title.previousElementSibling as HTMLElement;
    expect(eyebrow.textContent).toBe("GoalsRun a half marathonDeliverable");
    const addresses = (part: HTMLElement) =>
      within(part)
        .getAllByRole("link")
        .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(addresses(eyebrow)).toEqual([
      ["Goals", "/goals"],
      ["Run a half marathon", "/goals/5"],
    ]);

    const card = cardOf("About");
    expect(texts("status-label", card)).toEqual([status]);
    const [body] = all("card-body", card);
    expect([...(body?.children ?? [])].map((part) => part.textContent)).toEqual(about);
    expect(addresses(card)).toEqual([["Run a half marathon", "/goals/5"]]);

    expect(server.requests.map(({ path, search }) => path + search).sort()).toEqual([
      "/api/deliverables/34",
      "/api/goals",
      "/api/tasks?deliverableId=34",
    ]);
  });

  it("lists the planned tasks by day, then the unplanned ones, then those done earlier", async () => {
    await openDeliverable(
      // The detail's own tasks aren't the ones to show.
      deliverable({ tasks: [task({ id: 99, title: "Run 1 mile", day: "2027-01-14" })] }),
      // In the order the API gives, by day, and then those with none.
      [
        task({ id: 7, title: "Run 4 miles", day: "2027-01-09", doneOn: "2027-01-09" }),
        task({ id: 6, title: "Stretch", day: "2027-01-13" }),
        task({ id: 5, title: "Run 5 miles", day: "2027-01-13", doneOn: "2027-01-13" }),
        task({ id: 4, title: "Run 6 miles", day: "2027-01-14", doneOn: "2027-01-14" }),
        task({ id: 3, title: "Run 8 miles", day: "2027-01-16" }),
        task({ id: 2, title: "Book a massage", day: null }),
        task({ id: 1, title: "Pick a route", day: null, doneOn: "2027-01-08" }),
      ],
    );

    const card = cardOf("Tasks");
    expect(texts("card-caption", card)).toEqual(["4 of 7 done"]);
    expect(groups()).toEqual([
      ["Planned", ["Stretch, Wed 13 Jan", "Run 6 miles, Thu 14 Jan", "Run 8 miles, Sat 16 Jan"]],
      ["Unplanned", ["Book a massage, No day", "Pick a route, No day"]],
      ["Done earlier", ["Run 5 miles, Wed 13 Jan", "Run 4 miles, Sat 9 Jan"]],
    ]);

    const boxes = within(card).getAllByRole("checkbox");
    expect(boxes).toHaveLength(7);
    expect(boxes.every((box) => box.getAttribute("aria-disabled") === "true")).toBe(true);
    const done = ["Run 6 miles", "Pick a route", "Run 5 miles", "Run 4 miles"];
    for (const name of done) {
      expect(within(card).getByRole("checkbox", { name, checked: true })).toBeTruthy();
    }
    expect(within(card).getAllByRole("checkbox", { checked: true })).toHaveLength(done.length);
    const muted = all("list-row-title", card).filter((title) =>
      title.classList.contains("text-muted-foreground"),
    );
    expect(muted.map((title) => title.textContent)).toEqual(done);

    // There is nothing to press in the card yet, and the phone keeps the side column, after the tasks.
    expect(within(card).queryByRole("button")).toBeNull();
    const side = cardOf("About").closest("aside");
    expect(side?.contains(card)).toBe(false);
    expect(side?.classList.contains("hidden")).toBe(false);
    expect(card.compareDocumentPosition(cardOf("About"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it.each([
    { heading: "Planned", day: "2027-01-14", doneOn: null, shown: "Thu 14 Jan" },
    { heading: "Unplanned", day: null, doneOn: null, shown: "No day" },
    { heading: "Done earlier", day: "2026-12-31", doneOn: "2026-12-31", shown: "Thu 31 Dec 2026" },
  ])("has no heading but $heading when that group alone has tasks", async (row) => {
    const { heading, day, doneOn, shown } = row;
    await openDeliverable(deliverable(), [task({ id: 1, title: "Run 6 miles", day, doneOn })]);

    expect(groups()).toEqual([[heading, [`Run 6 miles, ${shown}`]]]);
  });

  it("says so when there are no tasks", async () => {
    await openDeliverable(deliverable());

    const card = cardOf("Tasks");
    expect(texts("empty-state", card)).toEqual(["No tasks yet."]);
    expect(all("card-caption", card)).toEqual([]);
    expect(groups()).toEqual([]);
    expect(all("list", card)).toEqual([]);
  });

  it("opens without waiting for the lists that the cache holds, and asks for them again", async () => {
    const shown = deliverable();
    const { dateChanges, tasks, ...listed } = shown;
    const { server, queryClient } = renderApp({
      path: "/goals",
      now: january,
      answers: {
        "/api/goals": [marathon],
        "/api/deliverables": [listed],
        "/api/deliverables/34": shown,
        "/api/tasks": [task({ id: 1, title: "Run 6 miles", day: "2027-01-14" })],
      },
    });
    const link = await screen.findByRole("link", { name: shown.title });
    await queryClient.query(taskQueries.deliverable(34));
    const never = new Promise(() => {});
    server.answers["/api/tasks"] = never;
    server.answers["/api/goals"] = never;
    for (const queries of [taskQueries, goalQueries]) {
      await queryClient.invalidateQueries({ queryKey: queries.all(), refetchType: "none" });
    }
    const before = server.requests.length;

    await userEvent.click(link);

    await screen.findByRole("heading", { level: 1, name: shown.title });
    expect(groups()).toEqual([["Planned", ["Run 6 miles, Thu 14 Jan"]]]);
    expect(within(cardOf("About")).getByRole("link").textContent).toBe(marathon.title);
    const asked = () => new Set(server.requests.slice(before).map(({ path }) => path));
    await waitFor(() =>
      expect(asked()).toEqual(new Set(["/api/deliverables/34", "/api/goals", "/api/tasks"])),
    );
  });

  it("moves a done task to those done earlier once its day is over", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 0, 14, 23, 59, 30);
    await openDeliverable(
      deliverable(),
      [task({ id: 1, title: "Run 6 miles", day: "2027-01-14", doneOn: "2027-01-14" })],
      () => clock,
    );
    expect(groups()).toEqual([["Planned", ["Run 6 miles, Thu 14 Jan"]]]);

    clock = new Date(2027, 0, 15, 0, 0, 30);
    await act(() => vi.advanceTimersByTimeAsync(60_000));

    expect(groups()).toEqual([["Done earlier", ["Run 6 miles, Thu 14 Jan"]]]);
  });

  it("lists each change of the due date in the order the API gives, under About", async () => {
    const change = { deliverableId: 34 };
    await openDeliverable(
      deliverable({
        dateChanges: [
          {
            ...change,
            id: 8,
            oldDate: "2027-02-07",
            newDate: "2027-02-14",
            changedAt: new Date(2027, 0, 9, 8, 14).toISOString(),
          },
          {
            ...change,
            id: 7,
            oldDate: "2027-02-08",
            newDate: "2027-02-07",
            changedAt: new Date(2026, 11, 6, 19, 42).toISOString(),
          },
        ],
      }),
    );

    const card = cardOf("Date changes");
    expect(texts("date-change-row", card)).toEqual([
      "Due date moved from 7 Feb to 14 Feb. +7 daysChanged 9 Jan 2027, 08:14",
      "Due date moved from 8 Feb to 7 Feb. −1 dayChanged 6 Dec 2026, 19:42",
    ]);
    expect(all("empty-state", card)).toEqual([]);
    const about = cardOf("About");
    expect(card.closest("aside")).toBe(about.closest("aside"));
    expect(about.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("says so when the due date has not moved", async () => {
    await openDeliverable(deliverable());

    const card = cardOf("Date changes");
    expect(texts("empty-state", card)).toEqual(["The due date has not moved."]);
    expect(all("list", card)).toEqual([]);
  });
});

type User = ReturnType<typeof userEvent.setup>;

const finished = deliverable({ state: "finished", finishedOn: "2027-01-14" });
const refusal: ApiError = { error: "Something went wrong on the server.", code: "internal" };

const button = (name: string) => screen.getByRole("button", { name });
const field = (name: string) => screen.getByRole("textbox", { name });
const goalPicker = () => screen.getByRole("combobox", { name: "Goal" });

/** The name of each button in the header, and whether it can be pressed. */
const headerButtons = () =>
  within(all("page-header")[0] as HTMLElement)
    .getAllByRole("button")
    .map((element) => [element.textContent, !element.hasAttribute("disabled")]);

/** What the About card says of how the deliverable stands. */
const standing = () => [
  ...texts("status-label", cardOf("About")),
  /Finished.*$/.exec(texts("detail-list", cardOf("About"))[0] ?? "")?.[0],
];

/** Opens a deliverable's screen, with ways to change it and to see what was written. */
async function openToChange(shown: DeliverableDetail, goals?: GoalWithStatus[]) {
  const app = await openDeliverable(shown, [], january, goals);
  const { answers, requests } = app.server;
  return {
    ...app,
    user: userEvent.setup(),
    /**
     * Has the server hold its answer to a write until the function this returns is
     * called, and give the deliverable like `after`, if there is one, from then on.
     */
    hold: (write: string, answer: unknown, after?: DeliverableDetail) => {
      let release = () => {};
      answers[write] = () =>
        new Promise((resolve) => {
          release = () => {
            if (after) {
              answers["/api/deliverables/34"] = after;
            }
            resolve(answer);
          };
        });
      return () => release();
    },
    /** Has the server give no such deliverable any more. */
    forget: () => {
      delete answers["/api/deliverables/34"];
      answers["/api/deliverables"] = [];
    },
    /** Has the server give what the screens around this one ask for. */
    answerOthers: () => {
      answers["/api/goals/5"] = { ...marathon, deliverables: [], dateChanges: [] };
      answers["/api/settings"] = [];
      answers["/api/backups"] = { lastBackupAt: null };
    },
    writes: () =>
      requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path, body }) => [`${method} ${path}`, body]),
  };
}

/** Presses "Delete deliverable", which asks first, and gives the question. */
async function askToDelete(user: User) {
  await user.click(button("Delete deliverable"));
  return screen.findByRole("alertdialog", { name: "Delete this deliverable?" });
}

/** Presses a button of an open question, which closes it. */
async function answer(user: User, question: HTMLElement, name: string) {
  await user.click(within(question).getByRole("button", { name }));
  await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
}

describe("finishing the deliverable and reopening it", () => {
  it("waits for the answer, then shows what the server gives, both ways", async () => {
    const { user, hold, writes } = await openToChange(deliverable());
    const finish = hold("POST /api/deliverables/34/finish", finished, finished);
    const reopen = hold("POST /api/deliverables/34/reopen", deliverable(), deliverable());
    const others = [
      ["Edit deliverable", true],
      ["Delete deliverable", true],
    ];
    expect(headerButtons()).toEqual([["Finish deliverable", true], ...others]);
    expect(standing()).toEqual(["In progress", "Finished–"]);

    await user.click(button("Finish deliverable"));
    await waitFor(() =>
      expect(headerButtons()).toEqual([["Finish deliverable", false], ...others]),
    );
    expect(standing()).toEqual(["In progress", "Finished–"]);
    finish();
    await waitFor(() => expect(headerButtons()).toEqual([["Reopen deliverable", true], ...others]));
    expect(standing()).toEqual(["Finished", "FinishedThu 14 Jan"]);

    await user.click(button("Reopen deliverable"));
    await waitFor(() =>
      expect(headerButtons()).toEqual([["Reopen deliverable", false], ...others]),
    );
    reopen();
    await waitFor(() => expect(headerButtons()).toEqual([["Finish deliverable", true], ...others]));
    expect(standing()).toEqual(["In progress", "Finished–"]);

    expect(writes()).toEqual([
      ["POST /api/deliverables/34/finish", undefined],
      ["POST /api/deliverables/34/reopen", undefined],
    ]);
    expect(all("toast")).toEqual([]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("editing the deliverable", () => {
  it("starts from the deliverable of a goal that is over, and shows the new due date and how it moved", async () => {
    const before = deliverable({ notes: "Long run on Saturdays." });
    const after = {
      ...before,
      dueDate: "2027-02-21",
      dateChanges: [
        {
          id: 8,
          deliverableId: 34,
          oldDate: "2027-02-14",
          newDate: "2027-02-21",
          changedAt: january.toISOString(),
        },
      ],
    };
    const missed: GoalWithStatus = { ...marathon, targetDate: "2027-01-10", status: "missed" };
    const passport: GoalWithStatus = {
      ...marathon,
      id: 2,
      title: "Renew the passport",
      status: "dropped",
      droppedAt: "2027-01-02T09:00:00.000Z",
    };
    const app = await openToChange(before, [passport, missed, spanish]);
    const { user, server, writes } = app;
    server.answers["PATCH /api/deliverables/34"] = () => {
      server.answers["/api/deliverables/34"] = after;
      return after;
    };

    await user.click(button("Edit deliverable"));
    await screen.findByRole("dialog", { name: "Edit deliverable" });
    expect(field("Title")).toHaveProperty("value", before.title);
    expect(field("Notes (optional)")).toHaveProperty("value", before.notes);
    expect(button("Start date, Mon 4 Jan")).toBeTruthy();
    expect(goalPicker().textContent).toBe(missed.title);
    await user.click(field("Title"));
    await user.tab();
    await user.keyboard("{Enter}");
    const picked = await screen.findByRole("option", { name: missed.title });
    await waitFor(() => expect(document.activeElement).toBe(picked));
    expect(screen.getAllByRole("option").map(({ textContent }) => textContent)).toEqual([
      missed.title,
      spanish.title,
    ]);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    await user.click(button("Due date, Sun 14 Feb"));
    await user.click(await screen.findByRole("button", { name: "Sun 21 Feb" }));
    await screen.findByRole("button", { name: "Due date, Sun 21 Feb" });
    await user.click(button("Save deliverable"));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(writes()).toEqual([["PATCH /api/deliverables/34", { dueDate: "2027-02-21" }]]);
    expect(texts("detail-list", cardOf("About"))[0]).toContain("Due dateSun 21 Feb");
    expect(texts("date-change-row", cardOf("Date changes"))).toEqual([
      "Due date moved from 14 Feb to 21 Feb. +7 daysChanged 14 Jan 2027, 09:00",
    ]);
  });

  it("stays on the screen while the dialog holds an unsaved change", async () => {
    const { user, router, answerOthers } = await openToChange(deliverable());
    answerOthers();
    await user.click(button("Edit deliverable"));
    await screen.findByRole("dialog", { name: "Edit deliverable" });
    await user.type(field("Title"), " again");

    // Not awaited, since a blocked navigation may never settle. It stands in for going
    // back, which the history of a test does without asking, unlike a browser's.
    void router.navigate({ to: "/settings" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/deliverables/34");
    expect(field("Title")).toHaveProperty("value", "Complete a 10-mile run again");

    await user.click(button("Cancel"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    void router.navigate({ to: "/settings" });
    await screen.findByRole("heading", { level: 1, name: "Settings" });
  });
});

describe("deleting the deliverable", () => {
  it("asks first, and then opens its goal in place of the deliverable's address", async () => {
    const app = await openToChange(deliverable());
    const { user, router, server, forget, answerOthers, writes } = app;
    answerOthers();
    void router.navigate({ to: "/settings" });
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    void router.navigate({ to: "/deliverables/$deliverableId", params: { deliverableId: 34 } });
    await screen.findByRole("heading", { level: 1, name: "Complete a 10-mile run" });
    server.answers["DELETE /api/deliverables/34"] = () => {
      forget();
      return 204;
    };

    const question = await askToDelete(user);
    expect(texts("confirmation-text", question)).toEqual([
      "Complete a 10-mile run will be deleted. Its tasks stay as standalone tasks.",
    ]);
    await answer(user, question, "Cancel");
    expect(writes()).toEqual([]);

    await answer(user, await askToDelete(user), "Delete deliverable");
    await screen.findByRole("heading", { level: 1, name: marathon.title });
    expect(router.state.location.pathname).toBe("/goals/5");
    expect(writes()).toEqual([["DELETE /api/deliverables/34", undefined]]);

    router.history.back();
    await screen.findByRole("heading", { level: 1, name: "Settings" });
  });

  it("can't be changed meanwhile, and leaves John where he went", async () => {
    const app = await openToChange(deliverable());
    const { user, router, queryClient, hold, forget, answerOthers } = app;
    answerOthers();
    const release = hold("DELETE /api/deliverables/34", 204);
    await answer(user, await askToDelete(user), "Delete deliverable");
    await waitFor(() =>
      expect(headerButtons()).toEqual([
        ["Finish deliverable", false],
        ["Edit deliverable", false],
        ["Delete deliverable", false],
      ]),
    );

    void router.navigate({ to: "/settings" });
    await screen.findByRole("heading", { level: 1, name: "Settings" });
    forget();
    release();
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/settings");
  });

  it("shows the not found screen when no answer came and the deliverable is gone", async () => {
    const { user, router, server, forget } = await openToChange(deliverable());
    server.answers["DELETE /api/deliverables/34"] = () => {
      forget();
      return new TypeError("Failed to fetch");
    };
    await answer(user, await askToDelete(user), "Delete deliverable");

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(button("Try again"));
    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(router.state.location.pathname).toBe("/deliverables/34");
    expect(screen.queryByText("Complete a 10-mile run")).toBeNull();
  });
});

describe("a change to the deliverable that failed", () => {
  const finish = { does: "a finish", start: deliverable(), item: "Finish deliverable" };
  const reopen = { does: "a reopen", start: finished, item: "Reopen deliverable" };
  const remove = { does: "a delete", start: deliverable(), item: "Delete deliverable" };
  const refused = { name: "was refused", answers: true, says: refusal.error };
  const unanswered = (says: string) => ({ name: "got no answer", answers: false, says });

  it.each([
    { ...finish, ...refused },
    {
      ...finish,
      ...unanswered(
        "The server didn't answer, so the deliverable may already be finished. Check its state before you finish it again.",
      ),
    },
    { ...reopen, ...refused },
    {
      ...reopen,
      ...unanswered(
        "The server didn't answer, so the deliverable may already be reopened. Check its state before you reopen it again.",
      ),
    },
    { ...remove, ...refused },
    {
      ...remove,
      ...unanswered(
        "The server didn't answer when you deleted the deliverable. It is still here, so you can delete it again.",
      ),
    },
  ])("says why under the header until the next write, after $does that $name", async (row) => {
    const { user, server, hold } = await openToChange(row.start);
    const failure = row.answers
      ? Response.json(refusal, { status: 500 })
      : new TypeError("Failed to fetch");
    for (const write of ["POST /finish", "POST /reopen", "DELETE "]) {
      server.answers[write.replace(" ", " /api/deliverables/34")] = failure;
    }

    if (row.item === "Delete deliverable") {
      await answer(user, await askToDelete(user), row.item);
    } else {
      await user.click(button(row.item));
    }
    if (!row.answers) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await user.click(button("Try again"));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    const [header] = all("page-header");
    expect(header?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(cardOf("Tasks"))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    const next = row.start === finished ? "reopen" : "finish";
    const release = hold(`POST /api/deliverables/34/${next}`, row.start);
    const primary = next === "finish" ? "Finish deliverable" : "Reopen deliverable";
    await waitFor(() => expect(button(primary)).toHaveProperty("disabled", false));
    await user.click(button(primary));
    await waitFor(() => expect(button(primary)).toHaveProperty("disabled", true));
    expect(screen.queryByRole("alert")).toBeNull();
    release();
    await waitFor(() => expect(button(primary)).toHaveProperty("disabled", false));
  });
});

describe("a deliverable that doesn't exist", () => {
  it("shows the not found screen", async () => {
    // The server has an empty list of tasks for it, and no 404.
    const { server } = renderApp({
      path: "/deliverables/99999",
      answers: { "/api/tasks": [], "/api/goals": [marathon] },
    });

    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(server.requests.map(({ path }) => path)).toContain("/api/deliverables/99999");
  });

  it("shows the not found screen once it is deleted, though it was open before", async () => {
    const user = userEvent.setup();
    const shown = deliverable();
    const { dateChanges, tasks, ...listed } = shown;
    const { router, server } = await openDeliverable(shown);
    server.answers["/api/deliverables"] = [listed] satisfies DeliverableWithState[];
    server.answers["DELETE /api/deliverables/34"] = () => {
      server.answers["/api/deliverables"] = [];
      delete server.answers["/api/deliverables/34"];
      return 204;
    };

    await user.click(within(screen.getByRole("main")).getByRole("link", { name: "Goals" }));
    await user.click(
      await screen.findByRole("button", { name: "Open the menu for Complete a 10-mile run" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Delete deliverable" }));
    await user.click(await screen.findByRole("button", { name: "Delete deliverable" }));
    await waitFor(() => expect(screen.queryByText("Complete a 10-mile run")).toBeNull());
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

    router.history.back();

    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(router.state.location.pathname).toBe("/deliverables/34");
    expect(screen.queryByText("Complete a 10-mile run")).toBeNull();
  });
});
