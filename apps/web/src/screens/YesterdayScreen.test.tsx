import {
  type ApiError,
  type DailySnapshot,
  type DayList,
  type DayTask,
  type DeliverableWithState,
  type EditTask,
  freezesAt,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { snapshotQueries } from "../api/snapshots.ts";
import { type RenderAppOptions, renderApp, type StubRequest } from "../test/renderApp.tsx";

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

const snapshotPath = `/api/snapshots/daily/${YESTERDAY}`;

/** Yesterday's daily snapshot, with made-up counts and only those, since the screen shows no more. */
function snapshot(
  counts: Partial<DailySnapshot["content"]["counts"]> = {},
  isFrozen = false,
): DailySnapshot {
  return {
    kind: "daily",
    periodStart: YESTERDAY,
    isFrozen,
    freezesAt: freezesAt(YESTERDAY).toISOString(),
    content: {
      counts: {
        planned: 0,
        done: 0,
        carriedOver: 0,
        movedByHand: 0,
        deliverablesFinished: 0,
        ...counts,
      },
      tasks: [],
      deliverablesFinished: [],
    },
  };
}

/** Opens the screen. Without an answer for the snapshot, the server has none. */
async function openYesterday(
  answer: unknown,
  now: RenderAppOptions["now"] = at(9, 0),
  snapshotAnswer?: unknown,
) {
  const app = renderApp({
    path: "/yesterday",
    now,
    answers: { [path]: answer, "/api/deliverables": [longRun], [snapshotPath]: snapshotAnswer },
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

/** Each row: its title, whether its box is checked, whether the title is muted and the box disabled. */
const boxes = () =>
  all("list-row").map((row) => {
    const [title] = all("list-row-title", row);
    const box = within(row).getByRole("checkbox", { name: title?.textContent ?? "" });
    return {
      title: title?.textContent,
      checked: box.getAttribute("aria-checked") === "true",
      muted: title?.classList.contains("text-muted-foreground"),
      disabled: box.getAttribute("aria-disabled") === "true",
    };
  });

/** One note, right above the one card, in the same column. */
function expectNote() {
  expect(texts("note")).toEqual([
    "Yesterday stays open until 12:00 today, then it is frozen. A task checked off here counts for Tue 9 Mar and leaves today's list.",
  ]);
  const [note] = all("note");
  const [card] = all("card");
  expect(card && note?.nextElementSibling).toBe(card);
  expect(note?.closest('[data-slot="columns"]')).not.toBeNull();
}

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

/** One card that says that yesterday is frozen, under this failure line if any, and nothing of its tasks. */
function expectFrozen(line = "") {
  expect(texts("card")).toEqual([`${line}${frozenText}Open daily snapshot`]);
  expect(all("note")).toEqual([]);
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
  it("lists the day's tasks in the order the API gives, with the done ones checked and a moved one disabled", async () => {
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
    const open = { checked: false, muted: false, disabled: false };
    const done = { checked: true, muted: true, disabled: false };
    expect(boxes()).toEqual([
      { title: "Run 5 miles", ...done },
      { title: "Spanish lesson 14", ...open },
      { title: "Call the dentist", ...open, disabled: true },
      { title: "Write 700 words", ...done },
      { title: "Pay the electricity bill", ...open },
      { title: "Book the physio", ...done },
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
    expect(all("note")).toEqual([]);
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
      expectNote();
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
    expectNote();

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

  const sideTitle = "Tue 9 Mar so far";

  const sideColumn = () => document.querySelector<HTMLElement>('[data-slot="columns"] > aside');

  /** What the side card says, part by part. It is the one card in the side column. */
  async function readSide() {
    await screen.findByRole("heading", { level: 2, name: sideTitle });
    const side = sideColumn();
    expect(all("card", side ?? undefined)).toHaveLength(1);
    return {
      heading: side?.querySelector("h2")?.textContent,
      mark: side?.querySelector('[data-slot="card-caption"]')?.textContent,
      rows: [...(side?.querySelectorAll("li") ?? [])].map((row) =>
        [...row.children].map((part) => part.textContent),
      ),
      under: side?.querySelector("ul + p")?.textContent,
      // The cards of the main column.
      main: all("card").filter((card) => !side?.contains(card)),
    };
  }

  it("has the day's counts so far in the side column, and when the day freezes", async () => {
    await openYesterday(
      list([run]),
      at(9, 0),
      snapshot({ planned: 7, done: 3, carriedOver: 2, movedByHand: 1 }),
    );

    const { main, ...side } = await readSide();
    expect(side).toEqual({
      heading: sideTitle,
      mark: "Not yet frozen",
      rows: [
        ["Tasks planned", "7"],
        ["Tasks done", "3"],
        ["Carried over to Wed 10 Mar", "2"],
        ["Deliverables finished", "–"],
      ],
      under: "Freezes Wed 10 Mar, 12:00.",
    });
    expect(main.map((card) => card.querySelector("h2")?.textContent)).toEqual(["Tasks"]);
  });

  it("has the side card beside an empty list too, with a dash for each count", async () => {
    await openYesterday(list([]), at(9, 0), snapshot());

    const { main, rows } = await readSide();
    expect(rows.map(([, count]) => count)).toEqual(["–", "–", "–", "–"]);
    expect(main.map((card) => card.textContent)).toEqual(["No tasks planned for yesterday."]);
  });

  const snapshotKey = snapshotQueries.daily(YESTERDAY).queryKey;

  it.each([
    { name: "the list is frozen and the snapshot isn't yet", isOpen: false },
    { name: "the snapshot is frozen and the list isn't yet", isOpen: true },
  ])("has no side card once $name", async ({ isOpen }) => {
    const { queryClient } = await openYesterday(
      list([run], isOpen),
      at(12, 0),
      snapshot({ planned: 1 }, isOpen),
    );
    await waitFor(() => expect(queryClient.getQueryState(snapshotKey)?.status).toBe("success"));
    await act(async () => {});

    expect(sideColumn()).toBeNull();
    if (isOpen) {
      expect(texts("list-row-title")).toEqual(["Run 5 miles"]);
    } else {
      expectFrozen();
    }
  });

  it.each([
    { name: "loads", answer: () => new Promise(() => {}), status: "pending", fetch: "fetching" },
    { name: "isn't there", answer: undefined, status: "success", fetch: "idle" },
    { name: "fails", answer: 500, status: "error", fetch: "idle" },
  ])("lists the tasks with no side card while the snapshot $name", async (row) => {
    const { queryClient } = await openYesterday(list([run]), at(9, 0), row.answer);
    await waitFor(() =>
      expect(queryClient.getQueryState(snapshotKey)).toMatchObject({
        status: row.status,
        fetchStatus: row.fetch,
      }),
    );
    await act(async () => {});

    expect(texts("list-row-title")).toEqual(["Run 5 miles"]);
    expect(sideColumn()).toBeNull();
  });

  it("drops the side card when the counts can't be read again, and keeps the tasks", async () => {
    const { server, queryClient } = await openYesterday(
      list([run]),
      at(9, 0),
      snapshot({ planned: 1 }),
    );
    await readSide();

    server.answers[snapshotPath] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(sideColumn()).toBeNull());
    expect(texts("list-row-title")).toEqual(["Run 5 miles"]);
  });

  it("shows the unreachable screen when no answer comes for the counts", async () => {
    renderApp({
      path: "/yesterday",
      now: at(9, 0),
      answers: {
        [path]: list([run]),
        "/api/deliverables": [longRun],
        [snapshotPath]: new TypeError("Failed to fetch"),
      },
    });

    await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
  });
});

const TOMORROW = "2027-03-11";
const dentist = task({ id: 1, title: "Call the dentist", day: TODAY });
const lesson = task({ id: 11, title: "Spanish lesson 14", day: "2027-03-12" });
const passport = task({ id: 23, title: "Renew the passport", day: null });
const ran = task({ id: 8, title: "Run 5 miles", state: "done", doneOn: YESTERDAY });

const button = (name: string) => screen.getByRole("button", { name });
const refusal = (error: string, code: string, status: number) =>
  Response.json({ error, code } satisfies ApiError, { status });
const frozen = () => refusal("That day is frozen.", "day_frozen", 409);

const never = () => new Promise<never>(() => {});

/** An answer that the server holds back until the test releases it. */
function held() {
  let release: (answer: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolve) => {
    release = resolve;
  });
  return { answer: () => promise, release };
}

const press = (title: string) =>
  userEvent.setup().click(screen.getByRole("checkbox", { name: title }));

describe("checking a task off on Yesterday", () => {
  const moved = task({ id: 9, title: "Order a lamp", state: "moved", day: TODAY, doneOn: TODAY });
  const line = "Call the dentist couldn't be checked off. That day is frozen.";

  /** Checks the whole Tasks card: these titles are done, the others open, and the moved one disabled. */
  function expectDone(...done: string[]) {
    expect(boxes()).toEqual(
      [ran, dentist, moved].map(({ title, state }) => ({
        title,
        checked: done.includes(title),
        muted: done.includes(title),
        disabled: state === "moved",
      })),
    );
    expect(texts("card-caption")).toEqual([`${done.length} of 3 done`]);
  }

  it.each([
    { title: "Call the dentist", sent: "/api/tasks/1/complete", done: [ran.title, dentist.title] },
    { title: "Run 5 miles", sent: "/api/tasks/8/reopen", done: [] },
  ])("shows a press on $title at once, and sends it for yesterday", async (row) => {
    const { server } = await openYesterday(list([ran, dentist, moved]));
    server.answers[`POST ${row.sent}`] = never;
    expectDone(ran.title);

    await press(row.title);

    await waitFor(() => expectDone(...row.done));
    expect(server.requests.filter(({ method }) => method === "POST")).toEqual([
      { method: "POST", path: row.sent, search: "", body: { day: YESTERDAY } },
    ]);
  });

  it.each([
    {
      name: "loses a task of today's that was saved",
      day: TODAY,
      refused: false,
      titles: ["Order a lamp", "Read 20 pages"],
    },
    {
      name: "loses an unplanned one that was saved",
      day: null,
      refused: false,
      titles: ["Order a lamp", "Read 20 pages"],
    },
    {
      name: "keeps one that was refused",
      day: TODAY,
      refused: true,
      titles: ["Order a lamp", "Call the dentist", "Read 20 pages"],
    },
  ])("$name, on Today that was open just before", async ({ day, refused, titles }) => {
    const checked = { ...dentist, day };
    const read = task({ id: 4, title: "Read 20 pages", day: null });
    const unplanned = day === null ? [checked, read] : [read];
    const today = day === null ? [moved] : [moved, checked];
    const { server } = renderApp({
      path: "/",
      now: at(9, 0),
      answers: {
        "/api/tasks": ({ search }: StubRequest) =>
          search === "?unplanned=true" ? unplanned : today,
        "/api/deliverables": [],
        "/api/settings": [],
        [path]: list([checked]),
        "POST /api/tasks/1/complete": refused
          ? frozen()
          : { ...checked, day: YESTERDAY, doneOn: YESTERDAY },
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole("link", { name: "Open yesterday" }));
    await screen.findByRole("heading", { level: 1, name: "Yesterday" });
    // With no new list from the server, only the cache can have lost it.
    server.answers["/api/tasks"] = never;
    if (!refused) {
      server.answers[path] = list([
        { ...checked, day: YESTERDAY, doneOn: YESTERDAY, state: "done" },
      ]);
    }

    await press("Call the dentist");
    await waitFor(() =>
      expect(server.requests.filter((request) => request.path === path)).toHaveLength(2),
    );
    await user.click(screen.getByRole("link", { name: "Go to today" }));

    await screen.findByRole("heading", { level: 1, name: "Today" });
    expect(texts("list-row-title")).toEqual(titles);
  });

  it("puts a refused one back, says why and reads the list again, which may be frozen by then", async () => {
    const { server, asked } = await openYesterday(list([ran, dentist, moved]));
    const answer = held();
    const reread = held();
    server.answers["POST /api/tasks/1/complete"] = answer.answer;
    await press("Call the dentist");
    await waitFor(() => expectDone(ran.title, dentist.title));

    server.answers[path] = reread.answer;
    answer.release(frozen());

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(line);
    const [card] = all("card");
    const [listed] = all("list");
    expect(card?.contains(alert)).toBe(true);
    expect(listed && alert.compareDocumentPosition(listed)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expectDone(ran.title));
    await waitFor(() => expect(asked()).toBe(2));

    reread.release(list([ran, dentist, moved], false));
    await screen.findByText(frozenText);
    expectFrozen(line);
  });

  it.each([
    { title: "Call the dentist", sent: "/api/tasks/1/complete", did: "checked off" },
    { title: "Run 5 miles", sent: "/api/tasks/8/reopen", did: "reopened" },
  ])("says where to look when $title may have been $did, by what shows then", async (row) => {
    const { server } = await openYesterday(list([ran, dentist, moved]));
    server.answers[`POST ${row.sent}`] = new TypeError("Failed to fetch");
    const noAnswer = `The server didn't answer when you ${row.did} ${row.title}.`;

    await press(row.title);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      `${noAnswer} The list shows whether it was saved.`,
    );

    // The frozen card has no list, and links to the snapshot.
    server.answers[path] = list([ran, dentist, moved], false);
    await press(row.title);
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    await screen.findByText(frozenText);
    expectFrozen(`${noAnswer} The daily snapshot shows whether it was saved.`);
  });

  /** Opens the screen, which can then be left open and come back into view on Thursday, with that day's list. */
  async function openOvernight(isOpen: boolean) {
    let clock = at(9, 0);
    const app = await openYesterday(list([ran, dentist, moved]), () => clock);
    return {
      ...app,
      comeBack: async () => {
        app.server.answers[`/api/days/${TODAY}`] = {
          day: TODAY,
          isOpen,
          tasks: [task({ id: 4, title: "Read 20 pages", day: TODAY })],
        } satisfies DayList;
        clock = at(24 + 9, 0);
        await act(async () => {
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await waitFor(() =>
          expect(
            screen.getByRole("heading", { level: 1 }).previousElementSibling?.textContent,
          ).toBe("TodayWed 10 Mar"),
        );
        expect(texts("list-row-title")).toEqual(isOpen ? ["Read 20 pages"] : []);
      },
    };
  }

  it.each([
    { name: "a refused check-off", title: "Call the dentist", answered: true, isOpen: true },
    { name: "an unanswered check-off", title: "Call the dentist", answered: false, isOpen: true },
    { name: "an unanswered reopening", title: "Run 5 miles", answered: false, isOpen: false },
  ])("says no more of $name on the next day, with isOpen $isOpen", async (row) => {
    const { server, comeBack } = await openOvernight(row.isOpen);
    const answer = row.answered ? frozen() : new TypeError("Failed to fetch");
    server.answers["POST /api/tasks/1/complete"] = answer;
    server.answers["POST /api/tasks/8/reopen"] = answer;
    await press(row.title);
    if (!row.answered) {
      await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    }
    await screen.findByRole("alert");

    await comeBack();

    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    {
      name: "a check-off",
      sent: "POST /api/tasks/1/complete",
      write: () => press("Call the dentist"),
    },
    {
      name: "a move from the menu",
      sent: "PATCH /api/tasks/1",
      write: async () => {
        const user = userEvent.setup();
        await user.click(button("Open the menu for Call the dentist"));
        await user.click(await screen.findByRole("menuitem", { name: "Move to tomorrow" }));
      },
    },
  ])("says nothing of $name that is refused only on the next day", async ({ sent, write }) => {
    const { server, queryClient, comeBack } = await openOvernight(true);
    const answer = held();
    server.answers[sent] = answer.answer;
    await write();
    await waitFor(() => expect(queryClient.isMutating()).toBe(1));
    await comeBack();

    answer.release(frozen());

    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    await act(async () => {});
    expect(texts("list-row-title")).toEqual(["Read 20 pages"]);
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

const menuButtons = () => screen.queryAllByRole("button", { name: /^Open the menu for / });
const toasts = () => all("toast").map((toast) => toast.querySelector("p")?.textContent);
/** Each row's title and what it says under it. A slot is found behind an open dialog too. */
const rows = () =>
  all("list-row").map((row) => [...texts("list-row-title", row), ...texts("list-row-detail", row)]);

/** Opens Yesterday with a server that saves each edit and delete, and lists the tasks as the real one does. */
async function openToChange(tasks: DayTask[], now?: RenderAppOptions["now"]) {
  let saved = tasks;
  let isOpen = true;
  // A task that is on the list though it is on another day was carried over, and stays on the list.
  const carriedOver = tasks.filter(({ day }) => day !== YESTERDAY).map(({ id }) => id);
  const app = await openYesterday(
    () =>
      list(
        saved.filter(({ id, day }) => day === YESTERDAY || carriedOver.includes(id)),
        isOpen,
      ),
    now,
  );
  const { answers, requests } = app.server;
  for (const { id } of tasks) {
    answers[`PATCH /api/tasks/${id}`] = ({ body }: StubRequest) => {
      saved = saved.map((each) => (each.id === id ? { ...each, ...(body as EditTask) } : each));
      return saved.find((each) => each.id === id);
    };
    answers[`DELETE /api/tasks/${id}`] = () => {
      saved = saved.filter((each) => each.id !== id);
      return 204;
    };
  }
  const user = userEvent.setup();
  return {
    ...app,
    user,
    pick: async (title: string, item: string) => {
      await user.click(button(`Open the menu for ${title}`));
      await user.click(await screen.findByRole("menuitem", { name: item }));
    },
    /** From now on the server says that yesterday is frozen. */
    freeze: () => {
      isOpen = false;
    },
    writes: () =>
      requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path: to, body }) => [`${method} ${to}`, body]),
    settled: () => waitFor(() => expect(app.queryClient.isMutating()).toBe(0)),
  };
}
type Opened = Awaited<ReturnType<typeof openToChange>>;

async function openDialog({ pick }: Opened, title: string, item: string, name: string) {
  await pick(title, item);
  return screen.findByRole("dialog", { name });
}
const openEdit = (app: Opened, title: string) => openDialog(app, title, "Edit task", "Edit task");
const openMove = (app: Opened, title: string) =>
  openDialog(app, title, "Move to another day", "Move task");

async function retitle({ user }: Opened, title: string) {
  const field = screen.getByRole("textbox", { name: "Title" });
  await user.clear(field);
  await user.type(field, title);
}

/** Picks this day of March 2027 in the move dialog, which shows tomorrow at first. */
async function pickDay({ user }: Opened, day: string) {
  await user.click(button("Day, Thu 11 Mar"));
  await user.click(await screen.findByRole("button", { name: day }));
  await screen.findByRole("button", { name: `Day, ${day}` });
}

describe("changing a task from Yesterday", () => {
  const planned = [
    "Edit task",
    "Move to tomorrow",
    "Move to another day",
    "Move to unplanned",
    "Delete task",
  ];

  it.each([
    { name: "an open task carried to today", own: dentist, items: planned },
    { name: "a done task", own: ran, items: planned },
    {
      name: "a task done today",
      own: { ...dentist, state: "moved" as const, doneOn: TODAY },
      items: planned,
    },
    {
      name: "a task with no day",
      own: passport,
      items: [
        "Edit task",
        "Plan for today",
        "Move to tomorrow",
        "Move to another day",
        "Delete task",
      ],
    },
  ])("has a menu in the row of $name", async ({ own, items }) => {
    const { user } = await openToChange([own]);

    await user.click(button(`Open the menu for ${own.title}`));

    const shown = await screen.findAllByRole("menuitem");
    expect(shown.map((item) => item.textContent)).toEqual(items);
  });

  it.each([
    {
      name: "a carried task to tomorrow",
      moving: dentist,
      item: "Move to tomorrow",
      sent: TOMORROW,
      says: "Call the dentist moved to Thu 11 Mar.",
      before: [["Call the dentist", "Also on today's list"]],
      after: [["Call the dentist", "Also on the list for Thu 11 Mar"]],
    },
    {
      name: "an unplanned task to today",
      moving: passport,
      item: "Plan for today",
      sent: TODAY,
      says: "Renew the passport moved to Wed 10 Mar.",
      before: [["Renew the passport", "Also in Unplanned"]],
      after: [["Renew the passport", "Also on today's list"]],
    },
    {
      name: "a done task to tomorrow, which takes it off the list",
      moving: ran,
      item: "Move to tomorrow",
      sent: TOMORROW,
      says: "Run 5 miles moved to Thu 11 Mar.",
      before: [["Run 5 miles"]],
      after: [],
    },
  ])("moves $name, and undoes it", async ({ moving, item, sent, says, before, after }) => {
    const { user, pick, writes, settled } = await openToChange([moving, lesson]);
    const other = ["Spanish lesson 14", "Also on the list for Fri 12 Mar"];
    expect(rows()).toEqual([...before, other]);

    await pick(moving.title, item);

    await waitFor(() => expect(toasts()).toEqual([says]));
    await settled();
    expect(rows()).toEqual([...after, other]);

    await user.click(button("Undo move"));
    await waitFor(() => expect(rows()).toEqual([...before, other]));
    await settled();
    const to = `PATCH /api/tasks/${moving.id}`;
    expect(writes()).toEqual([
      [to, { day: sent }],
      [to, { day: moving.day }],
    ]);
    expect(toasts()).toEqual([]);
    expect(texts("error-message")).toEqual([]);
  });

  it("undoes only the last of two moves made before the list is read again", async () => {
    const { server, user, pick, writes, settled } = await openToChange([dentist]);
    const save = server.answers["PATCH /api/tasks/1"] as (request: StubRequest) => unknown;
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.answers["PATCH /api/tasks/1"] = (request: StubRequest) => held.then(() => save(request));

    await pick("Call the dentist", "Move to tomorrow");
    await pick("Call the dentist", "Move to unplanned");
    release();
    await waitFor(() => expect(toasts()).toEqual(["Call the dentist moved to unplanned."]));
    await settled();
    expect(rows()).toEqual([["Call the dentist", "Also in Unplanned"]]);

    await user.click(button("Undo move"));
    await waitFor(() =>
      expect(rows()).toEqual([["Call the dentist", "Also on the list for Thu 11 Mar"]]),
    );
    await settled();
    expect(writes().map(([, body]) => body)).toEqual([
      { day: TOMORROW },
      { day: null },
      { day: TOMORROW },
    ]);
  });

  it.each([
    {
      name: "moves a task to today in the move dialog",
      changing: lesson,
      change: async (app: Opened) => {
        await openMove(app, lesson.title);
        await pickDay(app, "Wed 10 Mar");
        await app.user.click(button("Move task"));
      },
      sent: { day: TODAY },
      says: "Spanish lesson 14 moved to Wed 10 Mar.",
      row: ["Spanish lesson 14", "Also on today's list"],
    },
    {
      name: "retitles and moves a task in the edit dialog",
      changing: dentist,
      change: async (app: Opened) => {
        await openEdit(app, dentist.title);
        await retitle(app, "Call the physio");
        const day = screen.getByRole("combobox", { name: "Day" });
        expect(day.textContent).toBe("Wed 10 Mar");
        act(() => day.focus());
        const option = (name: string) =>
          waitFor(() => expect(document.activeElement).toBe(screen.getByRole("option", { name })));
        await app.user.keyboard("{Enter}");
        await option("Wed 10 Mar");
        await app.user.keyboard("{ArrowDown}");
        await option("Thu 11 Mar");
        await app.user.keyboard("{Enter}");
        await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
        await app.user.click(button("Save task"));
      },
      sent: { title: "Call the physio", day: TOMORROW },
      says: "Call the physio moved to Thu 11 Mar.",
      row: ["Call the physio", "Also on the list for Thu 11 Mar"],
    },
  ])("$name", async ({ changing, change, sent, says, row }) => {
    const app = await openToChange([changing]);

    await change(app);

    await waitFor(() => expect(all("dialog")).toEqual([]));
    await app.settled();
    expect(app.writes()).toEqual([[`PATCH /api/tasks/${changing.id}`, sent]]);
    expect(toasts()).toEqual([says]);
    expect(rows()).toEqual([row]);
  });

  it("deletes a task once that is confirmed", async () => {
    const { user, pick, writes, settled } = await openToChange([dentist, ran]);

    await pick("Call the dentist", "Delete task");
    const question = await screen.findByRole("alertdialog", { name: "Delete this task?" });
    expect(texts("confirmation-text", question)).toEqual([
      "Call the dentist will be deleted. Past snapshots do not change.",
    ]);
    expect(writes()).toEqual([]);

    await user.click(button("Delete task"));
    await waitFor(() => expect(rows()).toEqual([["Run 5 miles"]]));
    await settled();
    expect(writes()).toEqual([["DELETE /api/tasks/1", undefined]]);
  });

  // Each has the server refuse the next write, just before it is sent.
  const move = async ({ pick }: Opened, { title }: DayTask, refuse: () => void) => {
    refuse();
    await pick(title, "Move to tomorrow");
  };
  const undo = async (app: Opened, { title }: DayTask, refuse: () => void) => {
    await app.pick(title, "Move to tomorrow");
    await waitFor(() => expect(toasts()).toHaveLength(1));
    await app.settled();
    refuse();
    await app.user.click(button("Undo move"));
  };
  const remove = async ({ user, pick }: Opened, { title }: DayTask, refuse: () => void) => {
    refuse();
    await pick(title, "Delete task");
    await screen.findByRole("alertdialog");
    await user.click(button("Delete task"));
  };
  const moveRefused = "Call the dentist couldn't be moved. That day is frozen.";

  it.each([
    { name: "a move over the list", changing: dentist, press: move, says: moveRefused },
    {
      name: "a delete over the list",
      changing: dentist,
      press: remove,
      says: "Call the dentist couldn't be deleted. Something went wrong on the server.",
    },
    {
      name: "an undo in the card of an empty list",
      changing: ran,
      press: undo,
      says: "Run 5 miles couldn't be moved. That day is frozen.",
      sentence: "No tasks planned for yesterday.",
    },
    {
      name: "a move in the frozen card",
      changing: dentist,
      press: move,
      says: moveRefused,
      freezes: true,
      sentence: `${frozenText}Open daily snapshot`,
    },
    {
      name: "an undo in the frozen card",
      changing: dentist,
      press: undo,
      says: moveRefused,
      freezes: true,
      sentence: `${frozenText}Open daily snapshot`,
    },
  ])("says why the server refused $name", async (row) => {
    const { changing, press, says, freezes, sentence } = row;
    const app = await openToChange([changing]);
    const { answers } = app.server;

    await press(app, changing, () => {
      answers[`PATCH /api/tasks/${changing.id}`] = frozen();
      answers[`DELETE /api/tasks/${changing.id}`] = refusal(
        "Something went wrong on the server.",
        "internal",
        500,
      );
      if (freezes) {
        app.freeze();
      }
    });

    await waitFor(() => expect(texts("error-message")).toEqual([says]));
    await app.settled();
    expect(texts("error-message")).toEqual([says]);
    expect(texts("empty-state")).toEqual(sentence ? [sentence] : []);
    const [alert] = all("error-message");
    const [below] = all(sentence ? "empty-state" : "list", all("card")[0]);
    expect(below && alert?.compareDocumentPosition(below)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(all("card")).toHaveLength(1);
    expect(all("card")[0]?.contains(alert ?? null)).toBe(true);
    expect(toasts()).toEqual([]);
  });

  it.each([
    {
      name: "edit",
      send: async (app: Opened) => {
        const dialog = await openEdit(app, "Call the dentist");
        await retitle(app, "Call the physio");
        await app.user.click(button("Save task"));
        return dialog;
      },
      says: "Call the dentist couldn't be changed. That day is frozen.",
    },
    {
      name: "move",
      send: async (app: Opened) => {
        const dialog = await openMove(app, "Call the dentist");
        await app.user.click(button("Move task"));
        return dialog;
      },
      says: "Call the dentist couldn't be moved. That day is frozen.",
    },
  ])("says in the $name dialog alone why the server refused it", async ({ send, says }) => {
    const app = await openToChange([dentist]);
    app.server.answers["PATCH /api/tasks/1"] = frozen();

    const dialog = await send(app);

    const alert = await within(dialog).findByRole("alert");
    await app.settled();
    expect(alert.textContent).toBe(says);
    expect(all("error-message")).toEqual([alert]);
  });

  /** Opens something at 11:59, and then has the clock reach noon with the day frozen. */
  async function openUntilNoon(open: (app: Opened) => Promise<unknown>) {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = at(11, 59);
    const app = await openToChange([dentist], () => clock);
    await open(app);
    expect(all("dialog")).toHaveLength(1);

    const moveOn = async (to: Date) => {
      clock = to;
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    };
    app.freeze();
    await moveOn(at(12, 0));
    await screen.findByText(frozenText);
    await waitFor(() => expect(all("dialog")).toEqual([]));
    expect(app.writes()).toEqual([]);
    return { ...app, moveOn };
  }
  const editTitle = async (app: Opened) => {
    await openEdit(app, "Call the dentist");
    await retitle(app, "Call the physio");
  };

  it.each([
    { name: "the edit dialog", open: editTitle },
    {
      name: "the move dialog",
      open: async (app: Opened) => {
        await openMove(app, "Call the dentist");
        await pickDay(app, "Fri 12 Mar");
      },
    },
    {
      name: "the confirmation",
      open: async ({ pick }: Opened) => {
        await pick("Call the dentist", "Delete task");
        await screen.findByRole("alertdialog");
      },
    },
  ])("closes $name once the day is frozen, and sends nothing", async ({ open }) => {
    const { router, server, user } = await openUntilNoon(open);
    expectFrozen();
    expect(menuButtons()).toEqual([]);

    // Nothing that was typed or picked holds John on the screen.
    server.answers["/api/tasks"] = [];
    await user.click(screen.getByRole("link", { name: "Go to today" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/"));
  });

  it("doesn't open a closed dialog again when the next day's list is open", async () => {
    const { server, moveOn } = await openUntilNoon(editTitle);
    server.answers[`/api/days/${TODAY}`] = { day: TODAY, isOpen: true, tasks: [dentist] };

    await moveOn(at(24, 0));

    await waitFor(() => expect(rows()).toEqual([["Call the dentist"]]));
    expect(menuButtons()).toHaveLength(1);
    expect(all("dialog")).toEqual([]);
  });
});
