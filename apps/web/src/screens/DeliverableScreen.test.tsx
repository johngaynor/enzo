import type {
  ApiError,
  DayList,
  DeliverableDetail,
  DeliverableWithState,
  EditTask,
  GoalWithStatus,
  TaskWithHistory,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { taskQueries } from "../api/tasks.ts";
import { chatStatuses } from "../test/chatStatus.ts";
import { renderApp, type StubRequest } from "../test/renderApp.tsx";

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

/** A deliverable as the list of them all has it. */
const listed = ({ dateChanges, tasks, ...rest }: DeliverableDetail): DeliverableWithState => rest;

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
  others: DeliverableDetail[] = [],
) {
  const app = renderApp({
    path: `/deliverables/${shown.id}`,
    now,
    answers: {
      [`/api/deliverables/${shown.id}`]: shown,
      "/api/deliverables": [shown, ...others].map(listed),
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

const taskField = () =>
  screen.getByRole<HTMLInputElement>("textbox", { name: "New task for this deliverable" });
const addButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Add task" });
const dayChoice = () => screen.getByRole("combobox", { name: "Day" });
/** The button that shows the day of the date picker, or nothing while there is no picker. */
const datePicker = () => screen.queryByRole("button", { name: /^Date, / });
const errors = () => texts("field-error", document);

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

const noDeliverable: ApiError = {
  error: "There is no deliverable with that number.",
  code: "not_found",
};
const refuseTask = () => Response.json(noDeliverable, { status: 404 });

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

    expect(cardOf("Tasks").contains(taskField())).toBe(true);
    expect(taskField().placeholder).toBe("Add a task to this deliverable");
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
    await user.type(taskField(), "  Buy gels ");
    await user.click(addButton());

    await waitFor(() => expect(groups()).toEqual(shown));
    expect(posts()).toEqual([{ title: "Buy gels", day, deliverableId: 34 }]);
    expect(caption()).toEqual(["1 of 5 done"]);
    expect(screen.getByRole("checkbox", { name: "Buy gels", checked: false })).toBeTruthy();
    expect(taskField().value).toBe("");
    expect(addButton().disabled).toBe(true);

    // Saved, and not yet in the list that the screen has. It waits for that list alone.
    const reading = held();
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
    expect(taskField().value).toBe("");
    expect(dayChoice().textContent).toBe(choice);
    expect(datePicker()?.getAttribute("aria-label")).toBe(pickedDate);
    expect(posts()).toHaveLength(1);
  });

  it("shows the first one in place of the empty state, and keeps the focus in the field", async () => {
    const { user } = await openToAdd([]);

    await user.type(taskField(), "Buy gels{Enter}");

    await waitFor(() => expect(groups()).toEqual([["Unplanned", ["Buy gels, No day"]]]));
    expect(texts("card-caption", cardOf("Tasks"))).toEqual(["0 of 1 done"]);
    expect(all("empty-state", cardOf("Tasks"))).toEqual([]);
    expect(document.activeElement).toBe(taskField());
  });

  it("counts tomorrow from the new day just after midnight, before the screen has looked", async () => {
    let clock = new Date(2027, 0, 14, 23, 59);
    const { user, posts } = await openToAdd([], () => clock);
    await chooseDay(user, "Tomorrow");
    clock = new Date(2027, 0, 15, 0, 0);

    await user.type(taskField(), "Buy gels{Enter}");

    await waitFor(() => expect(groups()).toEqual([["Planned", ["Buy gels, Sat 16 Jan"]]]));
    expect(posts()).toEqual([{ title: "Buy gels", day: "2027-01-16", deliverableId: 34 }]);
  });

  it("takes away why the deliverable couldn't be finished, since adding is the next write", async () => {
    const { user, server } = await openToAdd([]);
    server.answers["POST /api/deliverables/34/finish"] = Response.json(refusal, { status: 500 });
    await user.click(button("Finish deliverable"));
    expect((await screen.findByRole("alert")).textContent).toBe(refusal.error);

    await user.type(taskField(), "Buy gels{Enter}");

    await screen.findByRole("checkbox", { name: "Buy gels" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("takes away why a task couldn't be checked off, since adding is the next write", async () => {
    const { user, server } = await openToAdd([massage]);
    server.answers["POST /api/tasks/2/complete"] = Response.json(refusal, { status: 500 });
    await user.click(screen.getByRole("checkbox", { name: "Book a massage" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      `Book a massage couldn't be checked off. ${refusal.error}`,
    );

    await user.type(taskField(), "Buy gels{Enter}");

    await screen.findByRole("checkbox", { name: "Buy gels" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("asks for a title and sends nothing when it is blank", async () => {
    const { user, posts } = await openToAdd([massage]);

    await user.type(taskField(), "   {Enter}");

    expect(errors()).toEqual(["Enter a title."]);
    expect(posts()).toEqual([]);
    expect(groups()).toEqual([["Unplanned", ["Book a massage, No day"]]]);
  });

  it.each([
    { name: "gives the title back", since: "", left: "Buy gels" },
    { name: "keeps what was typed since", since: "Pick a route", left: "Pick a route" },
  ])("takes a refused task away, says why, and $name", async ({ since, left }) => {
    const { user, saving } = await openToAdd([massage]);
    await user.type(taskField(), "Buy gels{Enter}");
    await waitFor(() =>
      expect(groups()).toEqual([["Unplanned", ["Book a massage, No day", "Buy gels, No day"]]]),
    );
    if (since) {
      await user.type(taskField(), since);
    }

    saving.release(refuseTask());

    await waitFor(() => expect(errors()).toEqual([noDeliverable.error]));
    expect(groups()).toEqual([["Unplanned", ["Book a massage, No day"]]]);
    expect(texts("card-caption", cardOf("Tasks"))).toEqual(["0 of 1 done"]);
    expect(taskField().value).toBe(left);
  });

  it.each([
    { name: "goes there once it is saved", isSaved: true, to: "/goals", shown: [] },
    {
      name: "stays to show why it was refused",
      isSaved: false,
      to: "/deliverables/34",
      shown: [noDeliverable.error],
    },
  ])("holds a tap on Goals while a task is saved, and $name", async (row) => {
    const { server, router, user, saving } = await openToAdd([]);
    server.answers["/api/deliverables"] = [];
    await user.type(taskField(), "Buy gels{Enter}");
    await screen.findByRole("checkbox", { name: "Buy gels" });

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
    expect(router.state.location.pathname).toBe("/deliverables/34");

    const saved = task({ id: 12, title: "Buy gels", day: null });
    saving.release(row.isSaved ? Response.json(saved, { status: 201 }) : refuseTask());
    await waitFor(() => expect(errors()).toEqual(row.shown));
    await waitFor(() => expect(router.state.location.pathname).toBe(row.to));
    if (!row.isSaved) {
      await act(() => new Promise((resolve) => setTimeout(resolve, 50)));
      expect(router.state.location.pathname).toBe(row.to);
      expect(taskField().value).toBe("Buy gels");
    }
  });
});

const never = () => new Promise<never>(() => {});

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
      "/api/deliverables",
      "/api/deliverables/34",
      "/api/goals",
      "/api/settings",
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
    expect(boxes.some((box) => box.getAttribute("aria-disabled") === "true")).toBe(false);
    const done = ["Run 6 miles", "Pick a route", "Run 5 miles", "Run 4 miles"];
    for (const name of done) {
      expect(within(card).getByRole("checkbox", { name, checked: true })).toBeTruthy();
    }
    expect(within(card).getAllByRole("checkbox", { checked: true })).toHaveLength(done.length);
    const muted = all("list-row-title", card).filter((title) =>
      title.classList.contains("text-muted-foreground"),
    );
    expect(muted.map((title) => title.textContent)).toEqual(done);

    // The phone keeps the side column, after the tasks.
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
    const { server, queryClient } = renderApp({
      path: "/goals",
      now: january,
      answers: {
        "/api/goals": [marathon],
        "/api/deliverables": [listed(shown)],
        "/api/deliverables/34": shown,
        "/api/tasks": [task({ id: 1, title: "Run 6 miles", day: "2027-01-14" })],
      },
    });
    const link = await screen.findByRole("link", { name: shown.title });
    await queryClient.query(taskQueries.deliverable(34));
    const lists = ["/api/tasks", "/api/goals", "/api/deliverables"];
    for (const list of lists) {
      server.answers[list] = never;
    }
    for (const queries of [taskQueries, goalQueries, deliverableQueries]) {
      await queryClient.invalidateQueries({ queryKey: queries.all(), refetchType: "none" });
    }
    const before = server.requests.length;

    await userEvent.click(link);

    await screen.findByRole("heading", { level: 1, name: shown.title });
    expect(groups()).toEqual([["Planned", ["Run 6 miles, Thu 14 Jan"]]]);
    expect(within(cardOf("About")).getByRole("link").textContent).toBe(marathon.title);
    const asked = () => new Set(server.requests.slice(before).map(({ path }) => path));
    await waitFor(() => expect(asked()).toEqual(new Set(["/api/deliverables/34", ...lists])));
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

const refusedWith = (error: string, code: string, status: number) =>
  Response.json({ error, code } satisfies ApiError, { status });
const frozen = () => refusedWith("That day is frozen.", "day_frozen", 409);

const stretch = task({ id: 6, title: "Stretch", day: "2027-01-13" });
const ran5 = task({ id: 5, title: "Run 5 miles", day: "2027-01-13", doneOn: "2027-01-13" });
const ran6 = task({ id: 4, title: "Run 6 miles", day: "2027-01-14", doneOn: "2027-01-14" });
const run7 = task({ id: 7, title: "Run 7 miles", day: "2027-01-14" });
const run8 = task({ id: 3, title: "Run 8 miles", day: "2027-01-16" });
const massage = task({ id: 2, title: "Book a massage", day: null });
const route = task({ id: 1, title: "Pick a route", day: null, doneOn: "2027-01-14" });
/** In the order the API gives. */
const seven = [stretch, ran5, ran6, run7, run8, massage, route];
const race = deliverable({ id: 33, title: "Run a 15 km race" });

/** What `groups` gives for those seven. */
const before = {
  Planned: [
    "Stretch, Wed 13 Jan",
    "Run 6 miles, Thu 14 Jan",
    "Run 7 miles, Thu 14 Jan",
    "Run 8 miles, Sat 16 Jan",
  ],
  Unplanned: ["Book a massage, No day", "Pick a route, No day"],
  "Done earlier": ["Run 5 miles, Wed 13 Jan"],
};

const button = (name: string) => screen.getByRole("button", { name });
const alerts = () => screen.queryAllByRole("alert").map((alert) => alert.textContent);

/** Opens the deliverable with a server that saves each edit, as the real one does. */
async function openWithTasks(tasks = seven) {
  const app = await openDeliverable(deliverable(), tasks, january, undefined, [race]);
  const { answers, requests } = app.server;
  const user = userEvent.setup();
  let saved = tasks;
  answers["/api/tasks"] = () => saved.filter(({ deliverableId }) => deliverableId === 34);
  for (const { id } of tasks) {
    answers[`PATCH /api/tasks/${id}`] = ({ body }: StubRequest) => {
      saved = saved.map((other) => (other.id === id ? { ...other, ...(body as EditTask) } : other));
      return saved.find((other) => other.id === id);
    };
  }
  const pick = async (title: string, item: string) => {
    await user.click(button(`Open the menu for ${title}`));
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };
  return {
    ...app,
    user,
    pick,
    press: (title: string) => user.click(screen.getByRole("checkbox", { name: title })),
    /** Picks "Delete task" on a row, and gives the confirmation that it opens. */
    askToDelete: async (title: string) => {
      await pick(title, "Delete task");
      return screen.findByRole("alertdialog", { name: "Delete this task?" });
    },
    forget: (gone: TaskWithHistory) => {
      saved = saved.filter(({ id }) => id !== gone.id);
    },
    writes: () =>
      requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path, body }) => [`${method} ${path}`, body]),
  };
}

/** Checks the whole Tasks card: these of the seven are done, the others open, in these groups. */
function expectTasks(done: TaskWithHistory[], shown: Partial<typeof before> = before) {
  expect(groups()).toEqual(Object.entries(shown));
  const card = cardOf("Tasks");
  for (const row of all("list-row", card)) {
    const [title] = all("list-row-title", row);
    const name = title?.textContent ?? "";
    const isDone = done.some((each) => each.title === name);
    const box = within(row).getByRole("checkbox", { name });
    expect([name, box.getAttribute("aria-checked")]).toEqual([name, String(isDone)]);
    expect([name, title?.classList.contains("text-muted-foreground")]).toEqual([name, isDone]);
  }
  expect(texts("card-caption", card)).toEqual([`${done.length} of 7 done`]);
}

describe("checking a deliverable's task off", () => {
  const { Planned, Unplanned } = before;

  it.each([
    { name: "ticks one of today", pressed: run7, done: [ran5, ran6, run7, route] },
    { name: "ticks one of a later day", pressed: run8, done: [ran5, ran6, run8, route] },
    {
      name: "ticks an open one of yesterday",
      pressed: stretch,
      doneOn: "2027-01-13",
      done: [stretch, ran5, ran6, route],
      shown: {
        Planned: Planned.slice(1),
        Unplanned,
        "Done earlier": ["Stretch, Wed 13 Jan", "Run 5 miles, Wed 13 Jan"],
      },
    },
    { name: "ticks an unplanned one", pressed: massage, done: [ran5, ran6, massage, route] },
    { name: "unticks one of today", pressed: ran6, done: [ran5, route] },
    { name: "unticks an unplanned one", pressed: route, done: [ran5, ran6] },
    {
      name: "unticks one done yesterday",
      pressed: ran5,
      done: [ran6, route],
      shown: {
        Planned: ["Stretch, Wed 13 Jan", "Run 5 miles, Wed 13 Jan", ...Planned.slice(1)],
        Unplanned,
      },
    },
  ])("$name, and shows it before the server answers", async (row) => {
    const { pressed, doneOn = "2027-01-14", done, shown } = row;
    const { queryClient, server, press, writes } = await openWithTasks();
    const action = pressed.doneOn === null ? "complete" : "reopen";
    const path = `POST /api/tasks/${pressed.id}/${action}`;
    server.answers[path] = never;
    expectTasks([ran5, ran6, route]);

    await press(pressed.title);

    await waitFor(() => expectTasks(done, shown));
    expect(writes()).toEqual([[path, pressed.day === null ? undefined : { day: pressed.day }]]);
    const cached = queryClient.getQueryData(taskQueries.deliverable(34).queryKey);
    expect(cached?.find(({ id }) => id === pressed.id)).toEqual({
      ...pressed,
      doneOn: action === "complete" ? doneOn : null,
    });
  });

  type Opened = Awaited<ReturnType<typeof openWithTasks>>;
  const press =
    (title: string) =>
    (app: Opened): Promise<unknown> =>
      app.press(title);

  it.each([
    {
      name: "a check-off",
      path: `POST /api/tasks/${run7.id}/complete`,
      write: press("Run 7 miles"),
      answer: frozen,
      meanwhile: [ran5, ran6, run7, route],
      line: "Run 7 miles couldn't be checked off. That day is frozen.",
    },
    {
      name: "a reopen",
      path: `POST /api/tasks/${ran6.id}/reopen`,
      write: press("Run 6 miles"),
      answer: frozen,
      meanwhile: [ran5, route],
      line: "Run 6 miles couldn't be reopened. That day is frozen.",
    },
    {
      name: "a delete",
      path: `DELETE /api/tasks/${run7.id}`,
      write: async ({ user, askToDelete }: Opened) => {
        await askToDelete("Run 7 miles");
        await user.click(button("Delete task"));
      },
      answer: () => refusedWith("Something went wrong on the server.", "internal", 500),
      meanwhile: [ran5, ran6, route],
      line: "Run 7 miles couldn't be deleted. Something went wrong on the server.",
    },
  ])("is as it was after $name that is refused, and says why until the next write", async (row) => {
    const app = await openWithTasks();
    const { answers } = app.server;
    const refused = held();
    answers[row.path] = refused.answer;
    answers[`POST /api/tasks/${massage.id}/complete`] = never;

    await row.write(app);
    await waitFor(() => expect(app.writes()).toHaveLength(1));
    await waitFor(() => expectTasks(row.meanwhile));
    // With no new list from the server, only the screen itself can put it back.
    answers["/api/tasks"] = never;
    refused.release(row.answer());

    const alert = await within(cardOf("Tasks")).findByRole("alert");
    expect(alerts()).toEqual([row.line]);
    const [list] = all("list", cardOf("Tasks"));
    expect(list && alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expectTasks([ran5, ran6, route]));

    await app.press("Book a massage");
    await waitFor(() => expectTasks([ran5, ran6, massage, route]));
    expect(alerts()).toEqual([]);
  });

  const carried = { ...run7, carryOverCount: 1 };

  it("counts one left open overnight for the day it was carried over to", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 0, 14, 23, 59, 30);
    const { server } = await openDeliverable(deliverable(), [run7], () => clock);
    server.answers["/api/tasks"] = [{ ...carried, day: "2027-01-15" }];
    server.answers[`POST /api/tasks/${run7.id}/complete`] = never;

    clock = new Date(2027, 0, 15, 0, 0, 30);
    await act(() => vi.advanceTimersByTimeAsync(60_000));
    await waitFor(() => expect(groups()).toEqual([["Planned", ["Run 7 miles, Fri 15 Jan"]]]));
    await userEvent.click(screen.getByRole("checkbox", { name: "Run 7 miles" }));

    await waitFor(() =>
      expect(server.requests.filter(({ method }) => method === "POST")).toMatchObject([
        { body: { day: "2027-01-15" } },
      ]),
    );
  });

  it.each([
    { on: "the deliverable", opened: "/", pressedAt: "/deliverables/34", shownAt: "/" },
    { on: "Today", opened: "/deliverables/34", pressedAt: "/", day: "Thu 14 Jan" },
    { on: "Yesterday", opened: "/deliverables/34", pressedAt: "/yesterday", day: "Wed 13 Jan" },
  ])("shows a tick on $on in the other list too, before the server answers", async (row) => {
    const { opened, pressedAt, shownAt = opened, day } = row;
    const yesterday: DayList = {
      day: "2027-01-13",
      isOpen: true,
      tasks: [{ ...carried, state: "open" }],
    };
    const { router, server } = renderApp({
      path: opened,
      now: january,
      answers: {
        "/api/tasks": ({ search }: StubRequest) => (search === "?unplanned=true" ? [] : [carried]),
        "/api/days/2027-01-13": yesterday,
        "/api/deliverables": [listed(deliverable())],
        "/api/deliverables/34": deliverable(),
        "/api/goals": [marathon],
        "/api/settings": [],
        [`POST /api/tasks/${carried.id}/complete`]: never,
      },
    });
    const titles: Record<string, string> = {
      "/": "Today",
      "/yesterday": "Yesterday",
      "/deliverables/34": "Complete a 10-mile run",
    };
    const arrive = (path: string) =>
      screen.findByRole("heading", { level: 1, name: titles[path] ?? "" });
    const box = (checked: boolean) =>
      screen.findByRole("checkbox", { name: "Run 7 miles", checked });
    await arrive(opened);
    await box(false);
    act(() => router.history.push(pressedAt));
    await arrive(pressedAt);
    // With no new list from the server, only the cache can show it.
    server.answers["/api/tasks"] = never;

    await userEvent.click(await box(false));
    await box(true);
    act(() => router.history.push(shownAt));
    await arrive(shownAt);

    await box(true);
    if (day) {
      const heading = day === "Wed 13 Jan" ? "Done earlier" : "Planned";
      expect(groups()).toEqual([[heading, [`Run 7 miles, ${day}`]]]);
    }
  });
});

describe("editing a deliverable's task", () => {
  const dialog = () => screen.queryByRole("dialog", { name: "Edit task" });

  it.each([
    { name: "a planned", title: "Run 7 miles" },
    { name: "an unplanned", title: "Book a massage" },
    { name: "a done earlier", title: "Run 5 miles" },
  ])("has a menu to edit or delete $name task, and not to move it", async ({ title }) => {
    const { user } = await openWithTasks();

    await user.click(button(`Open the menu for ${title}`));

    const items = await screen.findAllByRole("menuitem");
    expect(items.map((item) => item.textContent)).toEqual(["Edit task", "Delete task"]);
  });

  it.each([
    {
      name: "under its new day",
      select: "Day",
      from: "Thu 14 Jan",
      to: "Fri 15 Jan",
      sent: { day: "2027-01-15" },
      planned: before.Planned.with(2, "Run 7 miles, Fri 15 Jan"),
      caption: "3 of 7 done",
    },
    {
      name: "no more once it has another deliverable",
      select: "Deliverable (optional)",
      from: "Complete a 10-mile run",
      to: "Run a 15 km race",
      sent: { deliverableId: 33 },
      planned: before.Planned.toSpliced(2, 1),
      caption: "3 of 6 done",
    },
  ])("shows the saved task $name", async ({ select, from, to, sent, planned, caption }) => {
    const { user, pick, writes } = await openWithTasks();
    await pick("Run 7 miles", "Edit task");
    await screen.findByRole("dialog", { name: "Edit task" });
    const box = screen.getByRole("combobox", { name: select });
    expect(box.textContent).toBe(from);
    const option = (name: string) =>
      waitFor(() => expect(document.activeElement).toBe(screen.getByRole("option", { name })));
    act(() => box.focus());
    await user.keyboard("{Enter}");
    await option(from);
    await user.keyboard("{ArrowDown}");
    await option(to);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());

    await user.click(button("Save task"));

    await waitFor(() => expect(dialog()).toBeNull());
    expect(writes()).toEqual([[`PATCH /api/tasks/${run7.id}`, sent]]);
    expect(groups()).toEqual(Object.entries({ ...before, Planned: planned }));
    expect(texts("card-caption", cardOf("Tasks"))).toEqual([caption]);
    expect(all("toast")).toEqual([]);
  });

  it("stays on the screen while the dialog holds an unsaved change", async () => {
    const { user, router, server, pick, writes } = await openWithTasks();
    Object.assign(server.answers, {
      "/api/settings": [],
      "/api/backups": { lastBackupAt: null },
      "/api/chat/status": chatStatuses.missing,
    });
    await pick("Run 7 miles", "Edit task");
    await screen.findByRole("dialog", { name: "Edit task" });
    const title = screen.getByRole("textbox", { name: "Title" });
    await user.type(title, " slowly");

    // Not awaited, since a blocked navigation may never settle.
    void router.navigate({ to: "/settings" });
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/deliverables/34");
    expect(title).toHaveProperty("value", "Run 7 miles slowly");

    await user.click(button("Cancel"));
    await waitFor(() => expect(dialog()).toBeNull());
    await act(() => router.navigate({ to: "/settings" }));
    expect(router.state.location.pathname).toBe("/settings");
    expect(writes()).toEqual([]);
  });
});

describe("deleting a deliverable's task", () => {
  const closed = () => waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());

  it("asks first, and takes the row out once the server has answered", async () => {
    const { server, user, askToDelete, forget, writes } = await openWithTasks();
    const answer = held();
    server.answers[`DELETE /api/tasks/${run7.id}`] = answer.answer;

    const question = await askToDelete("Run 7 miles");
    expect(texts("confirmation-text", question)).toEqual([
      "Run 7 miles will be deleted. Past snapshots do not change.",
    ]);
    await user.click(button("Cancel"));
    await closed();
    expect(writes()).toEqual([]);

    await askToDelete("Run 7 miles");
    await user.click(button("Delete task"));
    await closed();
    await waitFor(() => expect(writes()).toEqual([[`DELETE /api/tasks/${run7.id}`, undefined]]));
    expectTasks([ran5, ran6, route]);

    forget(run7);
    answer.release(204);
    const planned = before.Planned.toSpliced(2, 1);
    await waitFor(() => expect(groups()).toEqual(Object.entries({ ...before, Planned: planned })));
    expect(texts("card-caption", cardOf("Tasks"))).toEqual(["3 of 6 done"]);
    expect(alerts()).toEqual([]);
  });

  it("still says why one couldn't be deleted when no task is left, and no more of an earlier write", async () => {
    const { server, user, press, askToDelete, forget } = await openWithTasks([run7]);
    server.answers[`POST /api/tasks/${run7.id}/complete`] = frozen();
    server.answers[`DELETE /api/tasks/${run7.id}`] = refusedWith(
      "There is no task with that number.",
      "not_found",
      404,
    );
    await press("Run 7 miles");
    await waitFor(() => expect(alerts()).toHaveLength(1));

    await askToDelete("Run 7 miles");
    forget(run7);
    await user.click(button("Delete task"));

    await screen.findByText("No tasks yet.");
    const card = cardOf("Tasks");
    const alert = await within(card).findByRole("alert");
    expect(alerts()).toEqual([
      "Run 7 miles couldn't be deleted. There is no task with that number.",
    ]);
    const [empty] = all("empty-state", card);
    expect(empty && alert.compareDocumentPosition(empty)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });
});

type User = ReturnType<typeof userEvent.setup>;

const finished = deliverable({ state: "finished", finishedOn: "2027-01-14" });
const refusal: ApiError = { error: "Something went wrong on the server.", code: "internal" };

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
      answers["/api/chat/status"] = chatStatuses.missing;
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
      answers: { "/api/tasks": [], "/api/goals": [marathon], "/api/deliverables": [] },
    });

    await screen.findByRole("heading", { level: 1, name: "Not found" });
    expect(server.requests.map(({ path }) => path)).toContain("/api/deliverables/99999");
  });

  it("shows the not found screen once it is deleted, though it was open before", async () => {
    const user = userEvent.setup();
    const { router, server } = await openDeliverable(deliverable());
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
