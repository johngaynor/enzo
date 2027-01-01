import type {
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
) {
  const app = renderApp({
    path: `/deliverables/${shown.id}`,
    now,
    answers: {
      [`/api/deliverables/${shown.id}`]: shown,
      "/api/tasks": tasks,
      "/api/goals": [spanish, marathon],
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

const field = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "New task for this deliverable" });
const addButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Add task" });
const dayChoice = () => screen.getByRole("combobox", { name: "Day" });
/** The button that shows the day of the date picker, or nothing while there is no picker. */
const datePicker = () => screen.queryByRole("button", { name: /^Date, / });
const errors = () => texts("field-error", document);

type User = ReturnType<typeof userEvent.setup>;

/** Picks a day from the select by keyboard. Gives all that it listed. */
async function chooseDay(user: User, option: string) {
  const isFocused = (title: string) =>
    waitFor(() => expect(document.activeElement).toBe(screen.getByRole("option", { name: title })));
  const picked = dayChoice().textContent ?? "";
  act(() => dayChoice().focus());
  await user.keyboard("{Enter}");
  await screen.findByRole("listbox");
  await isFocused(picked);
  const listed = screen.getAllByRole("option").map(({ textContent }) => textContent ?? "");
  for (const next of listed.slice(listed.indexOf(picked) + 1, listed.indexOf(option) + 1)) {
    await user.keyboard("{ArrowDown}");
    await isFocused(next);
  }
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(dayChoice().textContent).toBe(option);
  return listed;
}

/** An answer that the server holds back until the test releases it. */
function held() {
  let release: (answer: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolve) => {
    release = resolve;
  });
  return { answer: () => promise, release };
}

/** Opens the deliverable with these tasks. The answer to a new task waits for `saving.release`. */
async function openToAdd(tasks: TaskWithHistory[], now?: Date | (() => Date)) {
  const app = await openDeliverable(deliverable(), tasks, now);
  const saving = held();
  app.server.answers["POST /api/tasks"] = saving.answer;
  return {
    ...app,
    saving,
    user: userEvent.setup(),
    posts: () =>
      app.server.requests.filter(({ method }) => method === "POST").map(({ body }) => body),
  };
}

const refusal = { error: "There is no deliverable with that number.", code: "not_found" };
const refused = () => Response.json(refusal, { status: 404 });

describe("adding a task to a deliverable", () => {
  const sixMiles = task({ id: 4, title: "Run 6 miles", day: "2027-01-14", doneOn: "2027-01-14" });
  const eightMiles = task({ id: 3, title: "Run 8 miles", day: "2027-01-16" });
  const nineMiles = task({ id: 8, title: "Run 9 miles", day: "2027-01-18" });
  const massage = task({ id: 2, title: "Book a massage", day: null });
  const [six, eight, nine] = [
    "Run 6 miles, Thu 14 Jan",
    "Run 8 miles, Sat 16 Jan",
    "Run 9 miles, Mon 18 Jan",
  ];

  it("offers a title and a day, and a date picker at today for another one", async () => {
    const { user } = await openToAdd([]);

    expect(cardOf("Tasks").contains(field())).toBe(true);
    expect(field().placeholder).toBe("Add a task to this deliverable");
    expect(addButton().disabled).toBe(false);
    expect(dayChoice().textContent).toBe("No day");
    expect(datePicker()).toBeNull();

    const listed = await chooseDay(user, "Pick a day");
    expect(listed).toEqual(["No day", "Today", "Tomorrow", "Pick a day"]);
    expect(datePicker()?.getAttribute("aria-label")).toBe("Date, Thu 14 Jan");
  });

  it.each([
    {
      choice: "No day",
      day: null,
      planned: [six, eight, nine],
      unplanned: ["Book a massage, No day", "Buy gels, No day"],
    },
    {
      choice: "Today",
      day: "2027-01-14",
      planned: [six, "Buy gels, Thu 14 Jan", eight, nine],
      unplanned: ["Book a massage, No day"],
    },
    {
      choice: "Tomorrow",
      day: "2027-01-15",
      planned: [six, "Buy gels, Fri 15 Jan", eight, nine],
      unplanned: ["Book a massage, No day"],
    },
    {
      choice: "Pick a day",
      day: "2027-01-16",
      planned: [six, eight, "Buy gels, Sat 16 Jan", nine],
      unplanned: ["Book a massage, No day"],
    },
  ])("shows one for $choice in its place while it is saved, and once after", async (row) => {
    const { choice, day, planned, unplanned } = row;
    const before = [sixMiles, eightMiles, nineMiles, massage];
    const { server, user, saving, posts } = await openToAdd(before);
    const shown = [
      ["Planned", planned],
      ["Unplanned", unplanned],
    ];
    const caption = () => texts("card-caption", cardOf("Tasks"));
    expect(caption()).toEqual(["1 of 4 done"]);

    if (choice !== "No day") {
      await chooseDay(user, choice);
    }
    const pickedDate = choice === "Pick a day" ? "Date, Sat 16 Jan" : undefined;
    if (pickedDate) {
      await user.click(datePicker() as HTMLElement);
      await user.click(await screen.findByRole("button", { name: "Sat 16 Jan" }));
      await screen.findByRole("button", { name: pickedDate });
    }
    await user.type(field(), "  Buy gels ");
    await user.click(addButton());

    await waitFor(() => expect(groups()).toEqual(shown));
    expect(posts()).toEqual([{ title: "Buy gels", day, deliverableId: 34 }]);
    expect(caption()).toEqual(["1 of 5 done"]);
    expect(screen.getByRole("checkbox", { name: "Buy gels", checked: false })).toBeTruthy();
    expect(field().value).toBe("");
    expect(addButton().disabled).toBe(true);

    // Saved, and not yet in the list that the screen has. It waits for that list alone.
    const reading = held();
    const never = () => new Promise(() => {});
    server.answers["/api/tasks"] = reading.answer;
    server.answers["/api/deliverables/34"] = never;
    server.answers["/api/goals"] = never;
    const asked = server.requests.length;
    const added = task({ id: 12, title: "Buy gels", day });
    saving.release(Response.json(added, { status: 201 }));
    await waitFor(() =>
      expect(server.requests.slice(asked).map(({ path, search }) => path + search)).toContain(
        "/api/tasks?deliverableId=34",
      ),
    );
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(groups()).toEqual(shown);
    expect(addButton().disabled).toBe(true);

    // In the order the API gives: by day, then those with none, and the new one last of its own.
    const key = (each: TaskWithHistory) => each.day ?? "none";
    reading.release([...before, added].sort((a, b) => key(a).localeCompare(key(b))));
    await waitFor(() => expect(addButton().disabled).toBe(false));
    expect(groups()).toEqual(shown);
    expect(caption()).toEqual(["1 of 5 done"]);
    expect(field().value).toBe("");
    expect(dayChoice().textContent).toBe(choice);
    expect(datePicker()?.getAttribute("aria-label")).toBe(pickedDate);
    expect(posts()).toHaveLength(1);
  });

  it("shows the first one in place of the empty state, and keeps the focus in the field", async () => {
    const { user } = await openToAdd([]);

    await user.type(field(), "Buy gels{Enter}");

    await waitFor(() => expect(groups()).toEqual([["Unplanned", ["Buy gels, No day"]]]));
    expect(texts("card-caption", cardOf("Tasks"))).toEqual(["0 of 1 done"]);
    expect(all("empty-state", cardOf("Tasks"))).toEqual([]);
    expect(document.activeElement).toBe(field());
  });

  it("counts tomorrow from the new day just after midnight, before the screen has looked", async () => {
    let clock = new Date(2027, 0, 14, 23, 59);
    const { user, posts } = await openToAdd([], () => clock);
    await chooseDay(user, "Tomorrow");
    clock = new Date(2027, 0, 15, 0, 0);

    await user.type(field(), "Buy gels{Enter}");

    await waitFor(() => expect(groups()).toEqual([["Planned", ["Buy gels, Sat 16 Jan"]]]));
    expect(posts()).toEqual([{ title: "Buy gels", day: "2027-01-16", deliverableId: 34 }]);
  });

  it("asks for a title and sends nothing when it is blank", async () => {
    const { user, posts } = await openToAdd([massage]);

    await user.type(field(), "   {Enter}");

    expect(errors()).toEqual(["Enter a title."]);
    expect(posts()).toEqual([]);
    expect(groups()).toEqual([["Unplanned", ["Book a massage, No day"]]]);
  });

  it.each([
    { name: "gives the title back", since: "", left: "Buy gels" },
    { name: "keeps what was typed since", since: "Pick a route", left: "Pick a route" },
  ])("takes a refused task away, says why, and $name", async ({ since, left }) => {
    const { user, saving } = await openToAdd([massage]);
    await user.type(field(), "Buy gels{Enter}");
    await waitFor(() =>
      expect(groups()).toEqual([["Unplanned", ["Book a massage, No day", "Buy gels, No day"]]]),
    );
    if (since) {
      await user.type(field(), since);
    }

    saving.release(refused());

    await waitFor(() => expect(errors()).toEqual([refusal.error]));
    expect(groups()).toEqual([["Unplanned", ["Book a massage, No day"]]]);
    expect(texts("card-caption", cardOf("Tasks"))).toEqual(["0 of 1 done"]);
    expect(field().value).toBe(left);
  });

  it.each([
    { name: "goes there once it is saved", isSaved: true, to: "/goals", shown: [] },
    {
      name: "stays to show why it was refused",
      isSaved: false,
      to: "/deliverables/34",
      shown: [refusal.error],
    },
  ])("holds a tap on Goals while a task is saved, and $name", async (row) => {
    const { server, router, user, saving } = await openToAdd([]);
    server.answers["/api/deliverables"] = [];
    await user.type(field(), "Buy gels{Enter}");
    await screen.findByRole("checkbox", { name: "Buy gels" });

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(router.state.location.pathname).toBe("/deliverables/34");

    const saved = task({ id: 12, title: "Buy gels", day: null });
    saving.release(row.isSaved ? Response.json(saved, { status: 201 }) : refused());
    await waitFor(() => expect(errors()).toEqual(row.shown));
    await waitFor(() => expect(router.state.location.pathname).toBe(row.to));
    if (!row.isSaved) {
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(router.state.location.pathname).toBe(row.to);
      expect(field().value).toBe("Buy gels");
    }
  });
});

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

    // A task can only be added yet, and the phone keeps the side column, after the tasks.
    const buttons = within(screen.getByRole("main")).getAllByRole("button");
    expect(buttons.map(({ textContent }) => textContent)).toEqual(["Add task"]);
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
