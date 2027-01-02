import {
  type ApiError,
  type DailySnapshot,
  type Day,
  type DeliverableWithState,
  daysIn,
  type EditTask,
  freezesAt,
  type GoalWithStatus,
  type OnOff,
  periodFreezesAt,
  periodOf,
  type StressRatingWithContributors,
  type TaskWithHistory,
  type WeeklySnapshot,
  type WorkSession,
} from "@enzo/shared";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { goalQueries } from "../api/goals.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { taskQueries } from "../api/tasks.ts";
import {
  type Answer,
  type RenderAppOptions,
  renderApp,
  type StubRequest,
} from "../test/renderApp.tsx";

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
  movedFrom: null,
};

/** A time on Wed 10 Mar, on the app's clock. */
const at = (hours: number, minutes: number) => new Date(2027, 2, 10, hours, minutes);

/** Answers GET /api/tasks with a day's tasks, or with the unplanned ones when those are asked for. */
const taskLists = (tasks: unknown, unplanned: unknown) => (request: StubRequest) => {
  const list = request.search === "?unplanned=true" ? unplanned : tasks;
  return typeof list === "function" ? list(request) : list;
};

/** The address that the API gives the week of Wed 10 Mar at. */
const weekPath = "/api/snapshots/weekly/2027-03-08";

const sessionsPath = "/api/work-sessions";
const ratingsPath = "/api/stress-ratings";

async function openToday(
  tasks: unknown,
  now?: RenderAppOptions["now"],
  unplanned: TaskWithHistory[] = [],
  deliverables = [longRun],
  showCount: OnOff = "on",
  /** Left out, the goals can't be read, and Today has no Goals card. */
  goals?: Answer,
  /** Left out, the week of 8 Mar has no snapshot, and Today has no This week card. */
  thisWeek?: Answer,
  /** Left out, the work sessions can't be read, and Today has no Work clock card. */
  sessions?: Answer,
  showWork: OnOff = "on",
  /** Left out, the stress check-ins can't be read, and Today has no Mentals row. */
  ratings?: Answer,
  showMentals: OnOff = "on",
) {
  const app = renderApp({
    path: "/",
    now,
    answers: {
      "/api/tasks": taskLists(tasks, unplanned),
      "/api/deliverables": deliverables,
      "/api/settings": [
        { name: "show-carry-over-count", value: showCount },
        { name: "show-work", value: showWork },
        { name: "show-mentals", value: showMentals },
      ],
      "/api/goals": goals,
      [weekPath]: thisWeek,
      [sessionsPath]: sessions,
      [ratingsPath]: ratings,
    },
  });
  await screen.findByRole("heading", { level: 1, name: "Today" });
  return app;
}

/** Opens Today with this answer for the goals, one task for today unless told otherwise, and these unplanned ones. */
const openWithGoals = (
  goals: Answer,
  {
    tasks = [task({ id: 1, title: "Call the dentist" })],
    unplanned,
    now,
    thisWeek,
  }: {
    tasks?: TaskWithHistory[];
    unplanned?: TaskWithHistory[];
    now?: () => Date;
    thisWeek?: Answer;
  } = {},
) => openToday(tasks, now, unplanned, undefined, undefined, goals, thisWeek);

/** The elements of this `data-slot`, in a part or on the whole page. */
const all = (slot: string, part: ParentNode = document) => [
  ...part.querySelectorAll<HTMLElement>(`[data-slot="${slot}"]`),
];
const texts = (slot: string, part?: ParentNode) =>
  all(slot, part).map((element) => element.textContent);

function cardCalled(name: string): HTMLElement {
  const card = screen.getByRole("heading", { level: 2, name }).closest("section");
  if (!card) {
    throw new Error(`no ${name} card on the page`);
  }
  return card;
}
const tasksCard = () => cardCalled("Tasks");

/** Each row of a card: its title, whether its box is checked and whether the title is muted. */
const rows = (card = tasksCard()) =>
  all("list-row", card).map((row) => {
    const [title] = all("list-row-title", row);
    const box = within(row).getByRole("checkbox", { name: title?.textContent ?? "" });
    return {
      title: title?.textContent,
      checked: box.getAttribute("aria-checked"),
      muted: title?.classList.contains("text-muted-foreground"),
    };
  });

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

    expect(texts("card-caption", tasksCard())).toEqual(["2 of 6 done"]);
    expect(rows()).toEqual([
      { title: "Run 6 miles", checked: "true", muted: true },
      { title: "Write 800 words of chapter 3", checked: "false", muted: false },
      { title: "Spanish lesson 14", checked: "false", muted: false },
      { title: "Call the dentist", checked: "false", muted: false },
      { title: "Order a desk lamp", checked: "false", muted: false },
      { title: "Review next week's plan", checked: "true", muted: true },
    ]);
    const asked = server.requests.filter((request) => request.path === "/api/tasks");
    expect(asked.map((request) => request.search).sort()).toEqual([
      "?day=2027-03-10",
      "?unplanned=true",
    ]);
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

  it("leaves out how many times a task has carried over when that is off", async () => {
    const own = { deliverableId: longRun.id, movedFrom: "2027-01-12", carryOverCount: 2 };
    await openToday(
      [
        task({ id: 1, title: "Run 6 miles", ...own }),
        task({ id: 2, title: "Call the dentist", carryOverCount: 1 }),
      ],
      undefined,
      [task({ id: 3, title: "Renew the passport", day: null, carryOverCount: 1 })],
      [longRun],
      "off",
    );

    const details = (card: string) =>
      all("list-row", cardCalled(card)).map((row) => texts("list-row-detail", row));
    expect(details("Tasks")).toEqual([["Complete a 10-mile run · Moved here from Tue 12 Jan"], []]);
    expect(details("Unplanned")).toEqual([[]]);
  });

  it("says so when there are no tasks, with a link to the goals", async () => {
    const { server } = await openWithGoals(never, { tasks: [] });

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
    // The work sessions and the check-ins can't be read here, so they are asked for more than once.
    const asked = server.requests.filter(
      ({ path }) => path !== sessionsPath && path !== ratingsPath,
    );
    expect(asked.map((request) => request.path).sort()).toEqual([
      "/api/deliverables",
      "/api/goals",
      "/api/settings",
      weekPath,
      "/api/tasks",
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

/** A made-up work session, which runs when it has no end. */
const session = (id: number, start: Date, end?: Date): WorkSession => ({
  id,
  startedAt: start.toISOString(),
  endedAt: end?.toISOString() ?? null,
});

describe("the work clock on Today", () => {
  const morning = session(1, at(8, 2), at(11, 37));
  const running = session(2, at(13, 5));

  /** Opens Today with these sessions and one task. */
  const openWithClock = (
    sessions: WorkSession[],
    now: Date | (() => Date) = at(14, 42),
    showWork?: OnOff,
  ) =>
    openToday(
      [task({ id: 1, title: "Call the dentist" })],
      now,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      sessions,
      showWork,
    );

  const clockCard = () => screen.queryByRole("region", { name: "Work clock" });
  const clockButton = () =>
    within(screen.getByRole("region", { name: "Work clock" })).getByRole<HTMLButtonElement>(
      "button",
    );
  /** What each row of the card says, whether it has the ring, and the button at its end. */
  const clock = () =>
    all("list-row", clockCard() ?? document.createElement("section")).map((row) => ({
      title: within(row).getByRole("link").textContent,
      detail: texts("list-row-detail", row)[0],
      ring: all("running-mark", row).length === 1,
      button: texts("button", all("list-row-after", row)[0] ?? row)[0],
      icon: ["play", "square"].find((name) => row.querySelector(`button svg.lucide-${name}`)),
    }));
  const clockInButton = { button: "Clock in", icon: "play" };
  const clockOutButton = { button: "Clock out", icon: "square" };

  it.each([
    {
      state: "a running session after a finished one",
      sessions: [morning, running],
      now: at(14, 42),
      shows: {
        title: "Clocked in since 13:05",
        detail: "1h 37m this session · 5h 12m today",
        ring: true,
        ...clockOutButton,
      },
    },
    {
      state: "a session that runs since an earlier day",
      sessions: [session(1, new Date(2027, 2, 9, 22, 10))],
      now: at(14, 42),
      shows: {
        title: "Clocked in since Tue 9 Mar, 22:10",
        detail: "16h 32m this session · 14h 42m today",
        ring: true,
        ...clockOutButton,
      },
    },
    {
      state: "two finished sessions",
      sessions: [morning, session(2, at(13, 5), at(17, 50))],
      now: at(18, 0),
      shows: {
        title: "Clocked out at 17:50",
        detail: "8h 20m worked today, in 2 sessions",
        ring: false,
        ...clockInButton,
      },
    },
    {
      state: "no session",
      sessions: [],
      now: at(8, 0),
      shows: {
        title: "Not clocked in",
        detail: "No sessions today",
        ring: false,
        ...clockInButton,
      },
    },
  ])("shows $state in one row", async ({ sessions, now, shows }) => {
    await openWithClock(sessions, now);

    expect(clock()).toEqual([shows]);
    expect(clockButton().classList).toContain("bg-secondary");
    const primary = all("button").filter(({ classList }) => classList.contains("bg-primary"));
    expect(primary).toEqual([addButton()]);
  });

  it("stands first, above the field for a new task, and opens Work", async () => {
    const { router } = await openWithClock([running]);

    const main = document.querySelector('[data-slot="columns"]')?.firstElementChild;
    expect([...(main?.children ?? [])]).toEqual([
      clockCard(),
      field().closest("form"),
      cardCalled("Tasks"),
    ]);

    await userEvent.click(screen.getByRole("link", { name: "Clocked in since 13:05" }));
    await screen.findByRole("heading", { level: 1, name: "Work" });
    expect(router.state.location.pathname).toBe("/work");
  });

  it("isn't there while the Work area is off, also when a session runs", async () => {
    await openWithClock([running], undefined, "off");

    const main = document.querySelector('[data-slot="columns"]')?.firstElementChild;
    expect([...(main?.children ?? [])]).toEqual([field().closest("form"), cardCalled("Tasks")]);
    expect(clockCard()).toBeNull();
    expect(texts("list-row-title")).toEqual(["Call the dentist"]);
  });

  it("shows a clock in on another device within 10 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWithClock([]);
    expect(clock()[0]?.title).toBe("Not clocked in");

    server.answers[sessionsPath] = [running];
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(clock()[0]?.title).toBe("Clocked in since 13:05");
  });

  it("counts a new minute within a second", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let now = new Date(2027, 2, 10, 14, 41, 59);
    await openWithClock([running], () => now);
    expect(clock()[0]?.detail).toBe("1h 36m this session · 1h 36m today");

    now = at(14, 42);
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(clock()[0]?.detail).toBe("1h 37m this session · 1h 37m today");
  });

  it("goes when the sessions can't be read again, and keeps the tasks", async () => {
    const { server, queryClient } = await openWithClock([running]);
    expect(clockCard()).not.toBeNull();

    server.answers[sessionsPath] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(clockCard()).toBeNull());
    expect(texts("list-row-title")).toEqual(["Call the dentist"]);
  });

  const clockIn = {
    press: "Clock in",
    write: `POST ${sessionsPath}/clock-in`,
    before: [morning],
    after: [morning, session(2, at(14, 42))],
    title: "Clocked in since 14:42",
    next: "Clock out",
    nextWrite: `POST ${sessionsPath}/clock-out`,
  };
  const clockOut = {
    press: "Clock out",
    write: `POST ${sessionsPath}/clock-out`,
    before: [running],
    after: [session(2, at(13, 5), at(14, 42))],
    title: "Clocked out at 14:42",
    next: "Clock in",
    nextWrite: `POST ${sessionsPath}/clock-in`,
  };

  /** Every write that was sent, first to last. */
  const writes = (requests: StubRequest[]) =>
    requests
      .filter(({ method }) => method !== "GET")
      .map(({ method, path }) => `${method} ${path}`);

  it.each([clockIn, clockOut])("saves $press, with the button off meanwhile", async (row) => {
    const { server } = await openWithClock(row.before);
    const { answer, release } = held();
    server.answers[row.write] = async () => {
      const saved = await answer();
      server.answers[sessionsPath] = row.after;
      return saved;
    };

    await userEvent.click(clockButton());
    await waitFor(() => expect(clockButton().disabled).toBe(true));
    expect(clockButton().textContent).toBe(row.press);
    release(row.after.at(-1));

    await waitFor(() => expect(clockButton().disabled).toBe(false));
    expect(clock()).toMatchObject([{ title: row.title, button: row.next }]);
    expect(writes(server.requests)).toEqual([row.write]);
    expect(alerts()).toEqual([]);
  });

  it.each([clockIn, clockOut])(
    "has the button on again after $press while the week's snapshot doesn't answer",
    async (row) => {
      const { server } = await openToday(
        [task({ id: 1, title: "Call the dentist" })],
        at(14, 42),
        undefined,
        undefined,
        undefined,
        undefined,
        marchWeek(5),
        row.before,
      );
      await screen.findByRole("heading", { level: 2, name: "This week" });
      server.answers[row.write] = () => {
        server.answers[sessionsPath] = row.after;
        return row.after.at(-1);
      };
      server.answers[weekPath] = never;

      await userEvent.click(clockButton());

      await waitFor(() => expect(clockButton().textContent).toBe(row.next));
      await waitFor(() => expect(clockButton().disabled).toBe(false));
      // The week was asked for again, and still is.
      expect(server.requests.filter(({ path }) => path === weekPath)).toHaveLength(2);
    },
  );

  it.each([clockIn, clockOut])(
    "takes a double press of $press as one, for half a second after it is saved",
    async (row) => {
      const { server, queryClient } = await openWithClock(row.before);
      server.answers[row.write] = () => {
        server.answers[sessionsPath] = row.after;
        return row.after.at(-1);
      };
      server.answers[row.nextWrite] = row.after.at(-1);
      // From here on the time moves only as the test says.
      vi.useFakeTimers();
      const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));
      const isSaved = () =>
        clockButton().textContent === row.next && queryClient.isMutating() === 0;

      fireEvent.click(clockButton());
      for (let waited = 0; waited < 50 && !isSaved(); waited += 1) {
        await pass(1);
      }
      expect(isSaved()).toBe(true);
      fireEvent.click(clockButton());

      await pass(400);
      expect(clockButton().disabled).toBe(true);
      await pass(200);
      expect(clockButton().disabled).toBe(false);
      expect(writes(server.requests)).toEqual([row.write]);
    },
  );

  const refused = (error: string, code: string) => ({
    how: "the server refuses, since the other device was first",
    answer: Response.json({ error, code } satisfies ApiError, { status: 409 }),
    says: error,
  });
  const unanswered = (did: string) => ({
    how: "the server doesn't answer, though it was saved",
    answer: new TypeError("Failed to fetch"),
    says: `The server didn't answer when you ${did}. The clock shows whether it was saved.`,
  });
  const refusedIn = {
    ...clockIn,
    ...refused("You are already clocked in.", "already_clocked_in"),
  };
  const refusedOut = { ...clockOut, ...refused("You are not clocked in.", "not_clocked_in") };

  it.each([
    refusedIn,
    refusedOut,
    { ...clockIn, ...unanswered("clocked in") },
    { ...clockOut, ...unanswered("clocked out") },
  ])("says why above the row until the next press, after $press when $how", async (row) => {
    const { server } = await openWithClock(row.before);
    server.answers[row.write] = () => {
      server.answers[sessionsPath] = row.after;
      return row.answer;
    };

    await userEvent.click(clockButton());
    if (row.answer instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    expect(clockCard()?.contains(alert)).toBe(true);
    const list = within(screen.getByRole("region", { name: "Work clock" })).getByRole("list");
    expect(alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expect(clockButton().disabled).toBe(false));
    expect(clock()).toMatchObject([{ title: row.title, button: row.next }]);

    server.answers[row.nextWrite] = never;
    await userEvent.click(clockButton());
    await waitFor(() => expect(clockButton().disabled).toBe(true));
    expect(alerts()).toEqual([]);
  });

  it("takes the line away once another device has changed the clock since", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWithClock(refusedIn.before);
    server.answers[refusedIn.write] = () => {
      server.answers[sessionsPath] = refusedIn.after;
      return refusedIn.answer;
    };
    await userEvent.click(clockButton());
    await screen.findByRole("alert");

    // Reading the same again leaves it there.
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(alerts()).toEqual([refusedIn.says]);

    server.answers[sessionsPath] = [morning, session(2, at(14, 42), at(14, 50))];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(clock()[0]?.title).toBe("Clocked out at 14:50");
    expect(alerts()).toEqual([]);
  });

  it("keeps the line alone in the card while the sessions can't be read", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWithClock(refusedIn.before);
    server.answers[refusedIn.write] = () => {
      server.answers[sessionsPath] = 500;
      return refusedIn.answer;
    };

    await userEvent.click(clockButton());
    await screen.findByRole("alert");
    expect(clockCard()?.textContent).toBe(refusedIn.says);

    server.answers[sessionsPath] = refusedIn.after;
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(clock()).toMatchObject([{ title: refusedIn.title, button: refusedIn.next }]);
    expect(alerts()).toEqual([refusedIn.says]);
  });
});

describe("the Mentals row on Today", () => {
  /** A made-up check-in with only a level. */
  const checkIn = (id: number, ratedAt: Date, level: number): StressRatingWithContributors => ({
    id,
    level,
    ratedAt: ratedAt.toISOString(),
    note: null,
    adding: [],
    relieving: [],
  });
  // Newest first, as the API gives them.
  const three = [checkIn(3, at(14, 20), 3), checkIn(2, at(11, 30), 4), checkIn(1, at(7, 5), 2)];
  const saysThree = "Last stress check-in at 14:20, level 3 · 3 today";
  const running = session(1, at(13, 5));

  /** Opens Today at 14:42 with these check-ins, a running session and one task. */
  const openWithCheckIns = (
    ratings: StressRatingWithContributors[],
    showWork?: OnOff,
    showMentals?: OnOff,
  ) =>
    openToday(
      [task({ id: 1, title: "Call the dentist" })],
      at(14, 42),
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      [running],
      showWork,
      ratings,
      showMentals,
    );

  const clockCard = () => screen.queryByRole("region", { name: "Work clock" });
  const mentalsCard = () => screen.queryByRole("region", { name: "Stress check-in" });
  const detail = () => texts("list-row-detail", mentalsCard() ?? document.createElement("i"))[0];
  const mainColumn = () => [
    ...(document.querySelector('[data-slot="columns"]')?.firstElementChild?.children ?? []),
  ];

  it.each([
    { state: "the last of three check-ins", ratings: three, says: saysThree },
    { state: "that there are none", ratings: [], says: "No stress check-ins today" },
  ])("says $state, with two links to Mentals", async ({ ratings, says }) => {
    await openWithCheckIns(ratings);

    const card = screen.getByRole("region", { name: "Stress check-in" });
    expect(all("list-row", card)).toHaveLength(1);
    expect(detail()).toBe(says);
    const links = within(card).getAllByRole("link");
    expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
      ["Mentals", "/mentals"],
      ["Check in", "/mentals"],
    ]);
    expect(links[1]?.classList).toContain("bg-secondary");
  });

  it("stands under the work clock, above the field for a new task", async () => {
    await openWithCheckIns(three);

    expect(mentalsCard()).not.toBeNull();
    expect(mainColumn()).toEqual([
      clockCard(),
      mentalsCard(),
      field().closest("form"),
      cardCalled("Tasks"),
    ]);
  });

  it("stands there while the Work area is off too", async () => {
    await openWithCheckIns(three, "off");

    expect(clockCard()).toBeNull();
    expect(detail()).toBe(saysThree);
  });

  it("isn't there while Mentals is off, and the work clock stays", async () => {
    await openWithCheckIns(three, "on", "off");

    expect(mainColumn()).toEqual([clockCard(), field().closest("form"), cardCalled("Tasks")]);
    expect(clockCard()).not.toBeNull();
    expect(mentalsCard()).toBeNull();
  });

  it("shows a check-in on another device within 10 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWithCheckIns([]);
    expect(detail()).toBe("No stress check-ins today");

    server.answers[ratingsPath] = three;
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    expect(detail()).toBe(saysThree);
  });

  it("goes when the check-ins can't be read again, and keeps the rest", async () => {
    const { server, queryClient } = await openWithCheckIns(three);
    expect(mentalsCard()).not.toBeNull();

    server.answers[ratingsPath] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(mentalsCard()).toBeNull());
    expect(clockCard()).not.toBeNull();
    expect(rows().map(({ title }) => title)).toEqual(["Call the dentist"]);
  });

  it("stays as it was when John clocks out, with no dialog and no toast", async () => {
    const { server } = await openWithCheckIns(three);
    const before = mentalsCard()?.outerHTML;
    expect(detail()).toBe(saysThree);
    const ended = session(1, at(13, 5), at(14, 42));
    server.answers[`POST ${sessionsPath}/clock-out`] = () => {
      server.answers[sessionsPath] = [ended];
      return ended;
    };

    await userEvent.click(screen.getByRole("button", { name: "Clock out" }));
    await waitFor(() =>
      expect(screen.getByRole<HTMLButtonElement>("button", { name: "Clock in" }).disabled).toBe(
        false,
      ),
    );

    expect(mentalsCard()?.outerHTML).toBe(before);
    // A toast has the role of a dialog too.
    expect(screen.queryAllByRole("dialog")).toEqual([]);
    expect(all("toast")).toEqual([]);
  });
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
const exam: GoalWithStatus = {
  ...marathon,
  id: 6,
  title: "Pass the Spanish B1 exam",
  targetDate: "2027-06-12",
  progress: { finished: 1, total: 5 },
  pace: "off_pace",
};
const office: GoalWithStatus = {
  ...marathon,
  id: 7,
  title: "Set up the home office",
  targetDate: "2027-06-30",
  progress: { finished: 0, total: 0 },
  pace: null,
};
const achieved: GoalWithStatus = {
  ...marathon,
  id: 8,
  title: "Read 12 books",
  targetDate: "2027-02-28",
  achievedOn: "2027-02-20",
  status: "achieved",
  progress: { finished: 3, total: 3 },
};
const dropped: GoalWithStatus = {
  ...marathon,
  id: 9,
  title: "Learn the piano",
  targetDate: "2027-05-01",
  droppedAt: "2027-02-01T09:00:00.000Z",
  status: "dropped",
};

const sideColumn = () => document.querySelector<HTMLElement>('[data-slot="columns"] > aside');

describe("the goals at the side of Today", () => {
  /** The side column, once the goals are read. */
  async function findSide(): Promise<HTMLElement> {
    await screen.findByRole("heading", { level: 2, name: "Goals" });
    const side = sideColumn();
    if (!side) {
      throw new Error("no side column on the page");
    }
    return side;
  }

  /** Each goal's pace in the side column. */
  const paces = () => texts("status-label", sideColumn() ?? undefined);

  it("lists each active goal with its progress and pace, and opens it or all of them", async () => {
    const { router } = await openWithGoals([achieved, marathon, dropped, exam, office], {
      unplanned: [task({ id: 2, title: "Renew the passport", day: null })],
    });

    const side = await findSide();
    expect(all("card", side)).toHaveLength(1);
    expect(
      all("list-row", side).map((row) => [
        ...within(row)
          .getAllByRole("link")
          .map((link) => [link.textContent, link.getAttribute("href")]),
        within(row)
          .getByRole("progressbar", { name: "Deliverables finished" })
          .getAttribute("aria-valuetext"),
        texts("progress-bar-count", row),
        texts("status-label", row),
      ]),
    ).toEqual([
      [["Run a half marathon", "/goals/5"], "2 of 5", ["2 of 5"], ["On pace"]],
      [["Pass the Spanish B1 exam", "/goals/6"], "1 of 5", ["1 of 5"], ["Off pace"]],
      [["Set up the home office", "/goals/7"], "0 of 0", ["0 of 0"], []],
    ]);

    // The phone drops the side column. What Today is for stays in the main one, in its order.
    expect([...side.classList]).toEqual(expect.arrayContaining(["hidden", "md:flex"]));
    const main = side.previousElementSibling;
    const parts = [field().closest("form"), cardCalled("Tasks"), cardCalled("Unplanned")];
    expect([...(main?.children ?? [])]).toEqual(parts);

    await userEvent.setup().click(within(side).getByRole("link", { name: "3 active" }));
    await screen.findByRole("heading", { level: 1, name: "Goals" });
    expect(router.state.location.pathname).toBe("/goals");
  });

  it("says so when no goal is active", async () => {
    await openWithGoals([achieved]);

    const side = await findSide();
    expect(texts("empty-state", side)).toEqual(["No active goals."]);
    expect(within(side).getByRole("link").textContent).toBe("0 active");
    expect(within(side).getByRole("link").getAttribute("href")).toBe("/goals");
  });

  const goalsKey = goalQueries.list().queryKey;

  it.each([
    { name: "load", answer: () => never(), status: "pending", fetch: "fetching" },
    { name: "can't be read", answer: 500, status: "error", fetch: "idle" },
  ])("shows the tasks with no side card while the goals $name", async (row) => {
    const { queryClient } = await openWithGoals(row.answer);
    await waitFor(() =>
      expect(queryClient.getQueryState(goalsKey)).toMatchObject({
        status: row.status,
        fetchStatus: row.fetch,
      }),
    );
    await act(async () => {});

    expect(texts("list-row-title")).toEqual(["Call the dentist"]);
    expect(sideColumn()).toBeNull();
  });

  it("drops the card when the goals can't be read again, and keeps the tasks", async () => {
    const { server, queryClient } = await openWithGoals([marathon]);
    await findSide();

    server.answers["/api/goals"] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(sideColumn()).toBeNull());
    expect(texts("list-row-title")).toEqual(["Call the dentist"]);
  });

  it.each([
    { server: "moves on with it", minutesBehind: 0 },
    { server: "is a moment behind", minutesBehind: 1 },
  ])("shows a goal that goes off pace at midnight when the server $server", async (row) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = at(23, 59);
    const { server } = await openWithGoals([marathon], { now: () => clock });
    await findSide();
    expect(paces()).toEqual(["On pace"]);
    const passMinute = async () => {
      clock = new Date(clock.getTime() + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    };

    for (let minute = 0; minute < row.minutesBehind; minute++) {
      await passMinute();
      expect(paces()).toEqual(["On pace"]);
    }
    server.answers["/api/goals"] = [{ ...marathon, pace: "off_pace" }];
    await passMinute();

    await waitFor(() => expect(paces()).toEqual(["Off pace"]));
  });
});

/**
 * What the API gives for the open week that starts on this Monday. `counts` has how
 * many tasks were done and planned on each day, from Monday on.
 */
function week(monday: Day, counts: [done: number, planned: number][]): WeeklySnapshot {
  const period = periodOf("weekly", monday);
  const days = daysIn(period).map((day, index) => {
    const [done, planned] = counts[index] ?? [0, 0];
    return { day, done, planned };
  });
  const sum = (key: "done" | "planned") => days.reduce((total, day) => total + day[key], 0);
  return {
    kind: "weekly",
    periodStart: monday,
    isFrozen: false,
    freezesAt: periodFreezesAt(period).toISOString(),
    content: {
      counts: { planned: sum("planned"), done: sum("done"), deliverablesFinished: 0 },
      days,
      deliverablesFinished: [],
      deliverablesMovedForward: [],
      deliverablesSlipped: [],
    },
    work: null,
  };
}

/** The week of Wed 10 Mar, with this many of its 24 tasks done on that day. */
const marchWeek = (doneToday: number) =>
  week("2027-03-08", [
    [5, 6],
    [4, 6],
    [doneToday, 6],
    [0, 3],
    [0, 1],
    [0, 1],
    [0, 1],
  ]);

describe("this week at the side of Today", () => {
  const findWeek = async () => {
    await screen.findByRole("heading", { level: 2, name: "This week" });
    return cardCalled("This week");
  };
  /** The title of each card in the side column, first to last. */
  const sideTitles = () =>
    all("card", sideColumn() ?? document.createElement("aside")).map(
      (card) => card.querySelector("h2")?.textContent,
    );
  /** The sentence under the bars, or nothing when there is no card. */
  const sentence = () => texts("card-note", sideColumn() ?? undefined)[0];

  it("shows a bar for each day and the count above the goals, and opens the week", async () => {
    const { router } = await openWithGoals([marathon], { thisWeek: marchWeek(5) });

    const card = await findWeek();
    await waitFor(() => expect(sideTitles()).toEqual(["This week", "Goals"]));
    expect([...(sideColumn()?.classList ?? [])]).toEqual(
      expect.arrayContaining(["hidden", "md:flex"]),
    );
    expect(within(card).getByRole("img").getAttribute("aria-label")).toBe(
      "Tasks done out of tasks planned: Mon 8 Mar 5 of 6, Tue 9 Mar 4 of 6, " +
        "Wed 10 Mar 5 of 6 today, Thu 11 Mar 0 of 3, Fri 12 Mar 0 of 1, " +
        "Sat 13 Mar 0 of 1, Sun 14 Mar 0 of 1",
    );
    // The small size, which has no count under a bar.
    expect(all("day-bars-bar", card)).toHaveLength(7);
    expect(all("day-bars-count", card)).toEqual([]);
    expect(texts("card-note", card)).toEqual(["14 of 24 tasks done so far. Not yet frozen."]);

    await userEvent.setup().click(within(card).getByRole("link", { name: "8 to 14 Mar" }));
    await screen.findByText("Weekly snapshot · 8 to 14 Mar");
    expect(router.state.location.pathname).toBe("/snapshots");
    expect(router.state.location.search).toEqual({ kind: "weekly" });
    const tab = screen.getByRole("button", { name: "Weekly" });
    expect(tab.getAttribute("aria-pressed")).toBe("true");
  });

  it("says so when nothing is planned, and stands alone when the goals can't be read", async () => {
    await openWithGoals(500, { thisWeek: week("2027-03-08", []) });

    await findWeek();
    expect(sentence()).toBe("No tasks planned this week. Not yet frozen.");
    expect(sideTitles()).toEqual(["This week"]);
  });

  it("counts a task that is checked off once the server has saved it", async () => {
    const { server } = await openWithGoals([marathon], { thisWeek: marchWeek(5) });
    await findWeek();
    const saved = held();
    server.answers["POST /api/tasks/1/complete"] = saved.answer;
    server.answers[weekPath] = marchWeek(6);

    await userEvent.setup().click(screen.getByRole("checkbox", { name: "Call the dentist" }));
    await waitFor(() => expect(rows().map(({ checked }) => checked)).toEqual(["true"]));
    expect(sentence()).toBe("14 of 24 tasks done so far. Not yet frozen.");

    saved.release(task({ id: 1, title: "Call the dentist", doneOn: "2027-03-10" }));
    await waitFor(() => expect(sentence()).toBe("15 of 24 tasks done so far. Not yet frozen."));
  });

  const wednesday = {
    lastDay: "2027-03-10",
    path: weekPath,
    // The open tasks of the day before are carried over, and count on the new one too.
    answer: week("2027-03-08", [
      [0, 0],
      [0, 0],
      [1, 2],
      [0, 1],
    ]),
    behind: "1 of 2 tasks done so far. Not yet frozen.",
    shown: { sentence: "1 of 3 tasks done so far. Not yet frozen.", today: "Thu" },
    dates: "8 to 14 Mar",
  };

  it.each([
    { ...wednesday, name: "Thursday, when the server moves on with it", minutesBehind: 0 },
    { ...wednesday, name: "Thursday, when the server is a moment behind", minutesBehind: 1 },
    {
      name: "a new week, when the server is a moment behind",
      minutesBehind: 1,
      lastDay: "2027-03-14",
      path: "/api/snapshots/weekly/2027-03-15",
      answer: week("2027-03-15", [[0, 4]]),
      // The server has no snapshot yet of a week that hasn't come.
      behind: undefined,
      shown: { sentence: "0 of 4 tasks done so far. Not yet frozen.", today: "Mon" },
      dates: "15 to 21 Mar",
    },
  ])("is right within two minutes of midnight for $name", async (row) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(`${row.lastDay}T23:59`);
    const { server } = await openWithGoals([marathon], {
      now: () => clock,
      thisWeek: week("2027-03-08", [
        [0, 0],
        [0, 0],
        [1, 2],
      ]),
    });
    await findWeek();
    const passMinute = async () => {
      clock = new Date(clock.getTime() + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    };

    for (let minute = 0; minute < row.minutesBehind; minute++) {
      await passMinute();
      expect(sentence()).toBe(row.behind);
    }
    server.answers[row.path] = row.answer;
    await passMinute();

    await waitFor(() => expect(sentence()).toBe(row.shown.sentence));
    const card = cardCalled("This week");
    const marked = all("day-bars-today", card)[0]?.closest<HTMLElement>(
      '[data-slot="day-bars-day"]',
    );
    expect(texts("day-bars-name", marked ?? undefined)).toEqual([row.shown.today]);
    expect(within(card).getByRole("link").textContent).toBe(row.dates);
  });

  it.each([
    { name: "loads", answer: () => never(), status: "pending", fetch: "fetching" },
    { name: "can't be read", answer: 500, status: "error", fetch: "idle" },
    { name: "has no snapshot", answer: undefined, status: "success", fetch: "idle" },
  ])("shows the tasks and the goals without the card while the week $name", async (row) => {
    const { queryClient } = await openWithGoals([marathon], { thisWeek: row.answer });
    const { queryKey } = snapshotQueries.period(periodOf("weekly", "2027-03-10"));
    await waitFor(() =>
      expect(queryClient.getQueryState(queryKey)).toMatchObject({
        status: row.status,
        fetchStatus: row.fetch,
      }),
    );

    await waitFor(() => expect(sideTitles()).toEqual(["Goals"]));
    expect(rows().map(({ title }) => title)).toEqual(["Call the dentist"]);
  });

  it("drops the card when the week can't be read again, and keeps the rest", async () => {
    const { server, queryClient } = await openWithGoals([marathon], { thisWeek: marchWeek(5) });
    await waitFor(() => expect(sideTitles()).toEqual(["This week", "Goals"]));

    server.answers[weekPath] = 500;
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(sideTitles()).toEqual(["Goals"]));
    expect(rows().map(({ title }) => title)).toEqual(["Call the dentist"]);
  });
});

const ran = task({ id: 8, title: "Run 6 miles", doneOn: "2027-03-10" });
const spanish = task({ id: 11, title: "Spanish lesson 14", position: 1 });
const added = task({ id: 12, title: "Call the dentist", position: 2 });

const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "New task for today" });
const addButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Add task" });
const errors = () => texts("field-error");

/** Opens Today with these tasks. The answer to a new task waits for `answer`. */
async function openToAdd(tasks: TaskWithHistory[]) {
  const { server, router } = await openToday(tasks);
  let answer: (response: Response | Error) => void = () => {};
  server.answers["POST /api/tasks"] = () =>
    new Promise((resolve) => {
      answer = resolve;
    });
  return {
    server,
    router,
    user: userEvent.setup(),
    answer: (response: Response | Error) => answer(response),
    posts: () => server.requests.filter(({ method }) => method === "POST"),
  };
}

describe("adding a task for today", () => {
  it.each([
    { by: "Enter", to: "the list", tasks: [ran, spanish], before: "1 of 2 done", key: true },
    { by: "the button", to: "an empty day", tasks: [], before: undefined, key: false },
  ])("shows it last while it is saved, and after, by $by on $to", async (row) => {
    const { server, user, answer, posts } = await openToAdd(row.tasks);
    const titles = [...row.tasks.map(({ title }) => title), "Call the dentist"];
    const caption = row.tasks.length > 0 ? "1 of 3 done" : "0 of 1 done";
    expect(texts("card-caption")).toEqual(row.before ? [row.before] : []);

    await user.type(field(), `  Call the dentist ${row.key ? "{Enter}" : ""}`);
    if (!row.key) {
      await user.click(addButton());
    }

    await waitFor(() => expect(texts("list-row-title")).toEqual(titles));
    expect(posts().map(({ path, body }) => [path, body])).toEqual([
      ["/api/tasks", { title: "Call the dentist", day: "2027-03-10" }],
    ]);
    expect(field().value).toBe("");
    expect(texts("card-caption")).toEqual([caption]);
    expect(screen.queryByText("No tasks planned for today.")).toBeNull();
    const box = screen.getByRole("checkbox", { name: "Call the dentist" });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(box.hasAttribute("data-disabled")).toBe(true);
    expect(addButton().disabled).toBe(true);
    // The pending row has no handle, and no other row can be moved while it shows.
    const handles = () =>
      screen
        .queryAllByRole("button", { name: /^Move / })
        .map((handle) => [handle.getAttribute("aria-label"), handle.hasAttribute("disabled")]);
    expect(handles()).toEqual(row.tasks.map(({ title }) => [`Move ${title}`, true]));

    await user.type(field(), "Order a desk lamp{Enter}");
    expect(posts()).toHaveLength(1);
    expect(errors()).toEqual([]);
    expect(field().value).toBe("Order a desk lamp");

    // The day's list is enough. What else is read again may take its time.
    server.answers["/api/tasks"] = taskLists([...row.tasks, added], never);
    server.answers["/api/deliverables"] = never;
    answer(Response.json(added, { status: 201 }));
    await waitFor(() => {
      const boxes = screen.getAllByRole("checkbox", { name: "Call the dentist" });
      expect(boxes.map((own) => own.hasAttribute("data-disabled"))).toEqual([false]);
    });
    expect(addButton().disabled).toBe(false);
    expect(handles()).toEqual(titles.map((title) => [`Move ${title}`, false]));
    expect(texts("list-row-title")).toEqual(titles);
    expect(texts("card-caption")).toEqual([caption]);
    expect(field().value).toBe("Order a desk lamp");
  });

  it.each([
    { name: "nothing typed", typed: "" },
    { name: "only spaces", typed: "   " },
  ])("asks for a title and sends nothing, with $name", async ({ typed }) => {
    const { user, posts } = await openToAdd([spanish]);
    await user.click(field());
    await user.keyboard(`${typed}{Enter}`);

    expect(errors()).toEqual(["Enter a title."]);
    expect(posts()).toEqual([]);
    expect(texts("list-row-title")).toEqual(["Spanish lesson 14"]);

    await user.type(field(), "Call");
    expect(errors()).toEqual([]);
  });

  it.each([
    { name: "gives the title back", since: "", left: "Call the dentist" },
    { name: "keeps what was typed since", since: "Order a desk lamp", left: "Order a desk lamp" },
  ])("says why the server refused, and $name", async ({ since, left }) => {
    const { user, answer, posts } = await openToAdd([ran, spanish]);
    await user.type(field(), "Call the dentist{Enter}");
    await screen.findByRole("checkbox", { name: "Call the dentist" });
    if (since) {
      await user.type(field(), since);
    }

    const refusal: ApiError = { error: "That day is frozen.", code: "day_frozen" };
    answer(Response.json(refusal, { status: 409 }));

    await waitFor(() => expect(errors()).toEqual([refusal.error]));
    expect(texts("list-row-title")).toEqual(["Run 6 miles", "Spanish lesson 14"]);
    expect(texts("card-caption")).toEqual(["1 of 2 done"]);
    expect(field().value).toBe(left);

    // The refusal is about a title that is gone by then, so it doesn't come back.
    await user.clear(field());
    await user.keyboard("{Enter}");
    expect(errors()).toEqual(["Enter a title."]);
    await user.type(field(), "Call");
    expect(errors()).toEqual([]);
    expect(posts()).toHaveLength(1);
  });

  it.each([
    { name: "goes there once it is saved", status: 201, body: added, to: "/goals", shown: [] },
    {
      name: "stays to show why it was refused",
      status: 409,
      body: { error: "That day is frozen.", code: "day_frozen" },
      to: "/",
      shown: ["That day is frozen."],
    },
  ])("holds a tap on Goals while a task is saved, and $name", async (row) => {
    const { server, router, user, answer } = await openToAdd([spanish]);
    server.answers["/api/goals"] = [];
    await user.type(field(), "Call the dentist{Enter}");
    await screen.findByRole("checkbox", { name: "Call the dentist" });

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/");

    answer(Response.json(row.body, { status: row.status }));
    await waitFor(() => expect(errors()).toEqual(row.shown));
    await waitFor(() => expect(router.state.location.pathname).toBe(row.to));
    if (row.to === "/") {
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(router.state.location.pathname).toBe("/");
      expect(field().value).toBe("Call the dentist");
    }
  });

  it("adds to the new day just after midnight, before the screen has looked at the clock", async () => {
    let clock = at(23, 59);
    const { server } = await openToday(
      ({ search }: StubRequest) =>
        search === "?day=2027-03-11" ? [{ ...spanish, day: "2027-03-11" }] : [ran],
      () => clock,
    );
    server.answers["POST /api/tasks"] = () => new Promise(() => {});
    clock = at(24, 0);

    await userEvent.setup().type(field(), "Call the dentist{Enter}");

    await waitFor(() =>
      expect(texts("list-row-title")).toEqual(["Spanish lesson 14", "Call the dentist"]),
    );
    expect(screen.getByText("Thu 11 Mar")).toBeTruthy();
    const posts = server.requests.filter(({ method }) => method === "POST");
    expect(posts.map(({ body }) => body)).toEqual([
      { title: "Call the dentist", day: "2027-03-11" },
    ]);
  });

  it.each([
    { name: "gives the title back", since: "", left: "Call the dentist" },
    { name: "keeps what was typed since", since: "Order a desk lamp", left: "Order a desk lamp" },
  ])("names the task that may be saved after no answer, and $name", async ({ since, left }) => {
    const { user, answer } = await openToAdd([spanish]);
    await user.type(field(), "Call the dentist{Enter}");
    await screen.findByRole("checkbox", { name: "Call the dentist" });
    if (since) {
      await user.type(field(), since);
    }
    answer(new TypeError("Failed to fetch"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(field().value).toBe(left));
    expect(errors()).toEqual([
      `The server didn't answer, so "Call the dentist" may already be saved. Check the list before you add it again.`,
    ]);
  });

  it.each([
    { name: "nothing typed", typed: "" },
    { name: "a next title typed", typed: "Order a desk lamp" },
  ])("keeps the added task while a check-off waits, on Enter with $name", async ({ typed }) => {
    const { server, user, answer, posts } = await openToAdd([spanish]);
    const checkOff = held();
    server.answers["POST /api/tasks/11/complete"] = checkOff.answer;
    await user.type(field(), "Call the dentist{Enter}");
    await screen.findByRole("checkbox", { name: "Call the dentist" });
    await user.click(screen.getByRole("checkbox", { name: "Spanish lesson 14" }));

    // The check-off takes its turn after the task is saved.
    expect(posts()).toHaveLength(1);
    answer(Response.json(added, { status: 201 }));
    await waitFor(() => expect(posts()).toHaveLength(2));
    await new Promise((resolve) => setTimeout(resolve, 50));

    // Saved, and not in the list that the screen has. Another add would take its row away.
    await user.click(field());
    await user.keyboard(`${typed}{Enter}`);
    expect(texts("list-row-title")).toEqual(["Spanish lesson 14", "Call the dentist"]);
    expect(texts("card-caption")).toEqual(["1 of 2 done"]);
    expect(addButton().disabled).toBe(true);
    expect(errors()).toEqual([]);
    expect(field().value).toBe(typed);

    const done = { ...spanish, doneOn: "2027-03-10" };
    server.answers["/api/tasks"] = taskLists([done, added], []);
    checkOff.release(done);
    await waitFor(() => {
      const box = screen.getByRole("checkbox", { name: "Call the dentist" });
      expect(box.hasAttribute("data-disabled")).toBe(false);
    });
    expect(texts("list-row-title")).toEqual(["Spanish lesson 14", "Call the dentist"]);
    expect(texts("card-caption")).toEqual(["1 of 2 done"]);
    expect(addButton().disabled).toBe(false);
    expect(posts()).toHaveLength(2);
  });

  it("keeps no row for an added task that is moved away at once", async () => {
    const { server, user, answer } = await openToAdd([spanish]);
    await user.type(field(), "Call the dentist{Enter}");
    server.answers["/api/tasks"] = taskLists([spanish, added], []);
    answer(Response.json(added, { status: 201 }));
    await waitFor(() => expect(addButton().disabled).toBe(false));

    // The move waits, and the day's list no longer has the task that was added.
    server.answers["PATCH /api/tasks/12"] = never;
    await user.click(screen.getByRole("button", { name: "Open the menu for Call the dentist" }));
    await user.click(await screen.findByRole("menuitem", { name: "Move to tomorrow" }));

    await waitFor(() => expect(texts("list-row-title")).toEqual(["Spanish lesson 14"]));
    expect(texts("card-caption")).toEqual(["0 of 1 done"]);
    expect(addButton().disabled).toBe(false);
    const handle = screen.getByRole("button", { name: "Move Spanish lesson 14" });
    expect(handle.hasAttribute("disabled")).toBe(false);
  });

  it("counts in the day's snapshot that was open just before, and leaves a frozen one", async () => {
    const path = "/api/snapshots/daily/2027-03-10";
    const { server, router, queryClient } = renderApp({
      path: "/snapshots",
      answers: {
        "/api/tasks": taskLists([spanish], []),
        "/api/deliverables": [],
        "/api/settings": [],
        "POST /api/tasks": Response.json(added, { status: 201 }),
        [path]: dailySnapshot("2027-03-10", 1),
      },
    });
    await screen.findByText("0 of 1");
    const frozenDay = snapshotQueries.daily("2027-01-12").queryKey;
    queryClient.setQueryData(frozenDay, { ...dailySnapshot("2027-01-12", 1), isFrozen: true });

    await act(() => router.navigate({ to: "/" }));
    await screen.findByRole("heading", { level: 1, name: "Today" });
    server.answers["/api/tasks"] = taskLists([spanish, added], []);
    server.answers[path] = dailySnapshot("2027-03-10", 2);
    await userEvent.setup().type(field(), "Call the dentist{Enter}");
    await waitFor(() => {
      const box = screen.getByRole("checkbox", { name: "Call the dentist" });
      expect(box.hasAttribute("data-disabled")).toBe(false);
    });

    await act(() => router.navigate({ to: "/snapshots" }));
    await screen.findByText("0 of 2");
    expect(queryClient.getQueryState(frozenDay)?.isInvalidated).toBe(false);
  });
});

/** A made-up snapshot of a day so far, with this many tasks planned and none done. */
function dailySnapshot(day: Day, planned: number): DailySnapshot {
  return {
    kind: "daily",
    periodStart: day,
    isFrozen: false,
    freezesAt: freezesAt(day).toISOString(),
    content: {
      counts: { planned, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
      tasks: [],
      deliverablesFinished: [],
    },
  };
}

const never = () => new Promise<never>(() => {});

/** An answer that the server holds back until the test releases it. */
function held() {
  let release: (answer: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolve) => {
    release = resolve;
  });
  return { answer: () => promise, release };
}

const frozen = () =>
  Response.json({ error: "That day is frozen.", code: "day_frozen" } satisfies ApiError, {
    status: 409,
  });

/** The failure lines on the page, first to last. */
const alerts = () => screen.queryAllByRole("alert").map((alert) => alert.textContent);

const run = task({ id: 8, title: "Run 6 miles", doneOn: "2027-03-10" });
const dentist = task({ id: 1, title: "Call the dentist" });
const lamp = task({ id: 9, title: "Order a desk lamp" });

/** Opens Today with one task done and two open. */
async function openThree(goals?: Answer) {
  const app = await openWithGoals(goals, { tasks: [run, dentist, lamp] });
  const user = userEvent.setup();
  return {
    ...app,
    press: (title: string) => user.click(screen.getByRole("checkbox", { name: title })),
    posts: () => app.server.requests.filter(({ method }) => method === "POST"),
  };
}

/** Checks the whole Tasks card: these titles are done, the others open, all in their places. */
function expectDone(...done: string[]) {
  expect(rows()).toEqual(
    [run, dentist, lamp].map(({ title }) => ({
      title,
      checked: String(done.includes(title)),
      muted: done.includes(title),
    })),
  );
  expect(texts("card-caption", tasksCard())).toEqual([`${done.length} of 3 done`]);
}

describe("checking a task off on Today", () => {
  it("shows each press before the server answers, and sends them in order", async () => {
    const { server, press, posts } = await openThree([marathon]);
    const complete = held();
    const reopen = held();
    server.answers["POST /api/tasks/1/complete"] = complete.answer;
    server.answers["POST /api/tasks/1/reopen"] = reopen.answer;
    const reads = (path: string) =>
      server.requests.filter((request) => request.method === "GET" && request.path === path).length;
    const sent = { method: "POST", search: "", body: { day: "2027-03-10" } };

    await press("Call the dentist");
    await waitFor(() => expectDone("Run 6 miles", "Call the dentist"));
    await press("Call the dentist");
    await waitFor(() => expectDone("Run 6 miles"));
    expect(posts()).toEqual([{ ...sent, path: "/api/tasks/1/complete" }]);

    complete.release({ ...dentist, doneOn: "2027-03-10" });
    await waitFor(() => expect(posts()).toHaveLength(2));
    expect(posts()[1]).toEqual({ ...sent, path: "/api/tasks/1/reopen" });
    expectDone("Run 6 miles");
    // Each read of the tasks asks for today's and for the unplanned ones.
    const allReads = () => ["/api/tasks", "/api/deliverables", "/api/goals"].map(reads);
    expect(allReads()).toEqual([2, 1, 1]);

    reopen.release(dentist);
    await waitFor(() => expect(allReads()).toEqual([4, 2, 2]));
    expectDone("Run 6 miles");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    {
      name: "checked off",
      title: "Call the dentist",
      path: "/api/tasks/1/complete",
      shown: ["Run 6 miles", "Call the dentist"],
      line: "Call the dentist couldn't be checked off. That day is frozen.",
    },
    {
      name: "reopened",
      title: "Run 6 miles",
      path: "/api/tasks/8/reopen",
      shown: [],
      line: "Run 6 miles couldn't be reopened. That day is frozen.",
    },
  ])("goes back and says why when a task can't be $name", async ({ title, path, shown, line }) => {
    const { server, press } = await openThree();
    const refused = held();
    server.answers[`POST ${path}`] = refused.answer;
    server.answers["POST /api/tasks/9/complete"] = never;

    await press(title);
    await waitFor(() => expectDone(...shown));
    // With no new list from the server, only the screen itself can put it back.
    server.answers["/api/tasks"] = never;
    refused.release(frozen());

    const alert = await within(tasksCard()).findByRole("alert");
    expect(alert.textContent).toBe(line);
    const [list] = all("list", tasksCard());
    expect(list && alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expectDone("Run 6 miles"));

    await press("Order a desk lamp");
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    await waitFor(() => expectDone("Run 6 miles", "Order a desk lamp"));
  });

  it("takes back only the refused one of two tasks, and names each that is refused", async () => {
    const { server, press, posts } = await openThree();
    const refused = held();
    const refusedToo = held();
    server.answers["POST /api/tasks/1/complete"] = refused.answer;
    server.answers["POST /api/tasks/9/complete"] = refusedToo.answer;

    await press("Call the dentist");
    await press("Order a desk lamp");
    await waitFor(() => expectDone("Run 6 miles", "Call the dentist", "Order a desk lamp"));
    refused.release(frozen());

    expect((await screen.findByRole("alert")).textContent).toBe(
      "Call the dentist couldn't be checked off. That day is frozen.",
    );
    await waitFor(() => expect(posts()).toHaveLength(2));
    expectDone("Run 6 miles", "Order a desk lamp");

    refusedToo.release(frozen());
    await waitFor(() =>
      expect(alerts()).toEqual([
        "Call the dentist couldn't be checked off. That day is frozen.",
        "Order a desk lamp couldn't be checked off. That day is frozen.",
      ]),
    );
    await waitFor(() => expectDone("Run 6 miles"));
  });

  it.each([
    { presses: 2, afterEach: [false, false] },
    { presses: 3, afterEach: [true, true, false] },
  ])("shows the press that still waits, with $presses on one task refused", async (row) => {
    const { server, press } = await openThree();
    const answers = row.afterEach.map(held);
    let asked = 0;
    const next = () => answers[asked++]?.answer();
    server.answers["POST /api/tasks/1/complete"] = next;
    server.answers["POST /api/tasks/1/reopen"] = next;

    for (let pressed = 1; pressed <= row.presses; pressed++) {
      await press("Call the dentist");
      const checked = pressed % 2 === 1;
      await waitFor(() => expectDone("Run 6 miles", ...(checked ? ["Call the dentist"] : [])));
    }
    server.answers["/api/tasks"] = never;

    const lines = [
      "Call the dentist couldn't be checked off. That day is frozen.",
      "Call the dentist couldn't be reopened. That day is frozen.",
    ];
    for (const [index, checked] of row.afterEach.entries()) {
      answers[index]?.release(frozen());
      await waitFor(() => {
        expect(alerts()).toEqual(lines.slice(0, index + 1));
        expectDone("Run 6 miles", ...(checked ? ["Call the dentist"] : []));
      });
    }
  });
});

describe("putting today's tasks in order", () => {
  const handle = (title: string) => screen.getByRole("button", { name: `Move ${title}` });
  const heard = () => tasksCard().querySelector("[aria-live]")?.textContent;
  const shown = () => rows().map(({ title }) => title);
  const before = ["Run 6 miles", "Call the dentist", "Order a desk lamp"];
  const after = ["Order a desk lamp", "Run 6 miles", "Call the dentist"];

  it("moves a task by keyboard, and sends the day's ids once it is dropped", async () => {
    const { server, posts } = await openThree();
    server.answers["POST /api/tasks/reorder"] = [lamp, run, dentist];
    server.answers["/api/tasks"] = taskLists([lamp, run, dentist], []);
    const user = userEvent.setup();
    for (const row of all("list-row", tasksCard())) {
      const [title] = texts("list-row-title", row);
      const controls = [...row.querySelectorAll('button, [role="checkbox"]')];
      expect(controls).toEqual([
        handle(title ?? ""),
        within(row).getByRole("checkbox", { name: title ?? "" }),
        within(row).getByRole("button", { name: `Open the menu for ${title}` }),
      ]);
    }

    act(() => handle("Order a desk lamp").focus());
    const places: unknown[] = [];
    for (const key of ["[Space]", "[ArrowUp]", "[ArrowUp]"]) {
      await user.keyboard(key);
      places.push(heard());
    }
    expect(places).toEqual([
      "Order a desk lamp, 3 of 3",
      "Order a desk lamp, 2 of 3",
      "Order a desk lamp, 1 of 3",
    ]);
    expect(posts()).toEqual([]);

    await user.keyboard("[Enter]");
    expect(shown()).toEqual(after);
    const sent = {
      method: "POST",
      path: "/api/tasks/reorder",
      search: "",
      body: { day: "2027-03-10", taskIds: [9, 8, 1] },
    };
    await waitFor(() => expect(posts()).toEqual([sent]));

    await user.keyboard("[Space][ArrowDown]");
    expect(heard()).toBe("Order a desk lamp, 2 of 3");
    await user.keyboard("[Escape]");
    expect(heard()).toBe("Order a desk lamp, 1 of 3");
    expect(shown()).toEqual(after);
    expect(posts()).toEqual([sent]);
  });

  it("shows the new order at once, and the old one when the server refuses it", async () => {
    const { server, queryClient, press } = await openThree();
    const reorder = held();
    server.answers["POST /api/tasks/reorder"] = reorder.answer;
    server.answers["POST /api/tasks/1/complete"] = never;
    const user = userEvent.setup();
    // The list holds a dropped order for a moment by itself, so the cache is checked too.
    const cached = () =>
      queryClient.getQueryData(taskQueries.day("2027-03-10").queryKey)?.map(({ title }) => title);

    act(() => handle("Order a desk lamp").focus());
    await user.keyboard("[Space][ArrowUp][ArrowUp][Space]");
    expect(shown()).toEqual(after);
    await waitFor(() => expect(cached()).toEqual(after));

    // With no new list from the server, only the screen itself can put the old one back.
    server.answers["/api/tasks"] = never;
    reorder.release(frozen());
    const alert = await within(tasksCard()).findByRole("alert");
    expect(alert.textContent).toBe("The new order couldn't be saved. That day is frozen.");
    expect(cached()).toEqual(before);
    await waitFor(() => expect(shown()).toEqual(before));

    await press("Call the dentist");
    await waitFor(() => expect(alerts()).toEqual([]));
  });

  it("says that the order may have been saved when the server didn't answer", async () => {
    const { server } = await openThree();
    server.answers["POST /api/tasks/reorder"] = new TypeError("Failed to fetch");
    const user = userEvent.setup();

    act(() => handle("Order a desk lamp").focus());
    await user.keyboard("[Space][ArrowUp][Space]");
    await user.click(await screen.findByRole("button", { name: "Try again" }));

    expect((await screen.findByRole("alert")).textContent).toBe(
      "The server didn't answer when you changed the order. The list shows whether it was saved.",
    );
    await waitFor(() => expect(shown()).toEqual(before));
  });
});

const massage = task({
  id: 21,
  title: "Book a sports massage",
  day: null,
  deliverableId: longRun.id,
  movedFrom: "2027-01-12",
});
const partner = task({ id: 22, title: "Find a Spanish conversation partner", day: null });
const passport = task({ id: 23, title: "Renew the passport", day: null });

const unplannedCard = () => cardCalled("Unplanned");
const unplannedHeading = () => screen.queryByRole("heading", { level: 2, name: "Unplanned" });
const titles = (card: HTMLElement) => texts("list-row-title", card);
const planButton = (title: string) =>
  screen.queryByRole("button", { name: `Plan for today: ${title}` });

/** Opens Today with these tasks and these unplanned ones. */
async function openUnplanned(tasks: TaskWithHistory[], unplanned: TaskWithHistory[]) {
  const app = await openToday(tasks, undefined, unplanned);
  const user = userEvent.setup();
  return {
    ...app,
    plan: (title: string) =>
      user.click(screen.getByRole("button", { name: `Plan for today: ${title}` })),
    press: (title: string) => user.click(screen.getByRole("checkbox", { name: title })),
    writes: () => app.server.requests.filter(({ method }) => method !== "GET"),
  };
}

describe("the unplanned tasks on Today", () => {
  it.each([
    {
      name: "three under the Tasks card",
      tasks: [dentist],
      unplanned: [massage, partner, passport],
      caption: "3 tasks with no day",
      details: [["Complete a 10-mile run · Moved here from Tue 12 Jan"], [], []],
    },
    {
      name: "one under the empty state",
      tasks: [],
      unplanned: [passport],
      caption: "1 task with no day",
      details: [[]],
    },
  ])("lists $name", async ({ tasks, unplanned, caption, details }) => {
    await openUnplanned(tasks, unplanned);

    const cards = all("card");
    expect(cards).toHaveLength(2);
    expect(cards[1]).toBe(unplannedCard());
    expect(texts("empty-state", cards[0])).toHaveLength(tasks.length === 0 ? 1 : 0);
    expect(texts("card-caption", unplannedCard())).toEqual([caption]);
    expect(titles(unplannedCard())).toEqual(unplanned.map(({ title }) => title));
    expect(all("list-row", unplannedCard()).map((row) => texts("list-row-detail", row))).toEqual(
      details,
    );
  });

  it("shows no card when the only ones were done on an earlier day", async () => {
    await openUnplanned([dentist], [{ ...passport, doneOn: "2027-03-09" }]);

    expect(titles(tasksCard())).toEqual(["Call the dentist"]);
    expect(unplannedHeading()).toBeNull();
  });

  it("plans one for today before the server answers, last in the list", async () => {
    const { server, plan, writes } = await openUnplanned([run, dentist], [partner, passport]);
    const moved = held();
    server.answers["PATCH /api/tasks/22"] = moved.answer;
    const reads = () =>
      server.requests.filter(({ path }) => path === "/api/tasks").map(({ search }) => search);

    await plan("Find a Spanish conversation partner");

    const planned = ["Run 6 miles", "Call the dentist", "Find a Spanish conversation partner"];
    await waitFor(() => expect(titles(tasksCard())).toEqual(planned));
    expect(titles(unplannedCard())).toEqual(["Renew the passport"]);
    expect(texts("card-caption")).toEqual(["1 of 3 done", "1 task with no day"]);
    expect(writes()).toEqual([
      { method: "PATCH", path: "/api/tasks/22", search: "", body: { day: "2027-03-10" } },
    ]);
    expect(reads()).toHaveLength(2);

    const saved = { ...partner, day: "2027-03-10", position: 2 };
    server.answers["/api/tasks"] = taskLists([run, dentist, saved], [passport]);
    moved.release(saved);

    await waitFor(() =>
      expect(reads().slice(2).sort()).toEqual(["?day=2027-03-10", "?unplanned=true"]),
    );
    expect(titles(tasksCard())).toEqual(planned);
    expect(titles(unplannedCard())).toEqual(["Renew the passport"]);
    expect(alerts()).toEqual([]);
  });

  it("puts back only the refused one of two, and says why in the Unplanned card", async () => {
    const { server, plan } = await openUnplanned([dentist], [passport, massage, partner]);
    const refused = held();
    server.answers["PATCH /api/tasks/23"] = refused.answer;
    server.answers["PATCH /api/tasks/21"] = never;

    await plan("Renew the passport");
    await plan("Book a sports massage");
    await waitFor(() =>
      expect(titles(tasksCard())).toEqual([
        "Call the dentist",
        "Renew the passport",
        "Book a sports massage",
      ]),
    );
    expect(titles(unplannedCard())).toEqual(["Find a Spanish conversation partner"]);
    // With no new lists from the server, only the screen itself can put it back.
    server.answers["/api/tasks"] = never;
    refused.release(frozen());

    const alert = await within(unplannedCard()).findByRole("alert");
    expect(alert.textContent).toBe("Renew the passport couldn't be moved. That day is frozen.");
    expect(alerts()).toHaveLength(1);
    const [list] = all("list", unplannedCard());
    expect(list && alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() =>
      expect(titles(unplannedCard())).toEqual([
        "Renew the passport",
        "Find a Spanish conversation partner",
      ]),
    );
    expect(titles(tasksCard())).toEqual(["Call the dentist", "Book a sports massage"]);
  });

  it("still says why one couldn't be planned when its card is gone", async () => {
    const { server, plan } = await openUnplanned([], [passport]);
    const refused = held();
    server.answers["PATCH /api/tasks/23"] = refused.answer;

    await plan("Renew the passport");
    await waitFor(() => expect(titles(tasksCard())).toEqual(["Renew the passport"]));
    expect(unplannedHeading()).toBeNull();

    server.answers["/api/tasks"] = [];
    const gone: ApiError = { error: "There is no task with that number.", code: "not_found" };
    refused.release(Response.json(gone, { status: 404 }));

    await screen.findByText("No tasks planned for today.");
    await waitFor(() => expect(unplannedHeading()).toBeNull());
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe(
      "Renew the passport couldn't be moved. There is no task with that number.",
    );
    const [card] = all("card");
    expect(all("card")).toHaveLength(1);
    expect(card && alert.compareDocumentPosition(card)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("checks one off and reopens it in place, and counts only the open ones", async () => {
    const { server, press, writes } = await openUnplanned(
      [],
      [passport, { ...massage, doneOn: "2027-03-10" }, { ...partner, doneOn: "2027-03-09" }],
    );
    const complete = held();
    server.answers["POST /api/tasks/23/complete"] = complete.answer;
    server.answers["POST /api/tasks/23/reopen"] = never;
    const expectPassport = (done: boolean) => {
      expect(rows(unplannedCard())).toEqual([
        { title: "Renew the passport", checked: String(done), muted: done },
        { title: "Book a sports massage", checked: "true", muted: true },
      ]);
      expect(planButton("Renew the passport") === null).toBe(done);
      expect(planButton("Book a sports massage")).toBeNull();
      expect(texts("card-caption", unplannedCard())).toEqual(done ? [] : ["1 task with no day"]);
    };
    expectPassport(false);

    await press("Renew the passport");
    await waitFor(() => expectPassport(true));
    await press("Renew the passport");
    await waitFor(() => expectPassport(false));

    complete.release({ ...passport, doneOn: "2027-03-10" });
    await waitFor(() => expect(writes()).toHaveLength(2));
    const sent = { method: "POST", search: "", body: undefined };
    expect(writes()).toEqual([
      { ...sent, path: "/api/tasks/23/complete" },
      { ...sent, path: "/api/tasks/23/reopen" },
    ]);
    expectPassport(false);
  });

  it("says in the Unplanned card why one of them couldn't be checked off", async () => {
    const { server, press } = await openUnplanned([dentist], [passport]);
    server.answers["POST /api/tasks/23/complete"] = frozen();

    await press("Renew the passport");

    const alert = await within(unplannedCard()).findByRole("alert");
    expect(alert.textContent).toBe(
      "Renew the passport couldn't be checked off. That day is frozen.",
    );
    expect(alerts()).toHaveLength(1);
    await waitFor(() =>
      expect(rows(unplannedCard())).toEqual([
        { title: "Renew the passport", checked: "false", muted: false },
      ]),
    );
  });
});

const lesson = task({ id: 11, title: "Spanish lesson 14" });

const button = (name: string) => screen.getByRole("button", { name });
/** By its name, since a toast has the role of a dialog too. */
const moveDialog = () => screen.queryByRole("dialog", { name: "Move task" });
const toasts = () => all("toast").map((toast) => toast.querySelector("p")?.textContent);
/** The titles in the first or second card. Unlike a role, a slot is found behind an open dialog too. */
const titlesIn = (card: number) => texts("list-row-title", all("card")[card]);

/** Opens Today with a server that saves each edit and puts a moved task last, as the real one does. */
async function openMoves(
  tasks: TaskWithHistory[],
  unplanned: TaskWithHistory[] = [],
  deliverables = [longRun],
  goals?: Answer,
) {
  const app = await openToday(tasks, undefined, unplanned, deliverables, undefined, goals);
  const { answers, requests } = app.server;
  const user = userEvent.setup();
  let saved = [...tasks, ...unplanned];
  answers["/api/tasks"] = ({ search }: StubRequest) =>
    saved.filter(({ day }) => search === (day === null ? "?unplanned=true" : `?day=${day}`));
  const saveEdit = (editing: TaskWithHistory, fields: EditTask) => {
    const before = saved.find(({ id }) => id === editing.id) ?? editing;
    const after = { ...before, ...fields };
    saved =
      after.day === before.day
        ? saved.map((other) => (other.id === after.id ? after : other))
        : [...saved.filter(({ id }) => id !== after.id), after];
    return after;
  };
  const saveMove = (moving: TaskWithHistory, day: string | null) => saveEdit(moving, { day });
  for (const each of saved) {
    answers[`PATCH /api/tasks/${each.id}`] = ({ body }: StubRequest) =>
      saveEdit(each, body as EditTask);
  }
  const pick = async (title: string, item: string) => {
    await user.click(button(`Open the menu for ${title}`));
    await user.click(await screen.findByRole("menuitem", { name: item }));
  };
  return {
    ...app,
    user,
    saveEdit,
    saveMove,
    pick,
    /** Opens the dialog for a task, and picks this day of March 2027 in it. */
    pickDay: async (title: string, day: string) => {
      await pick(title, "Move to another day");
      const dialog = await screen.findByRole("dialog", { name: "Move task" });
      await user.click(button("Day, Thu 11 Mar"));
      await user.click(await screen.findByRole("button", { name: day }));
      await screen.findByRole("button", { name: `Day, ${day}` });
      return dialog;
    },
    moves: () => requests.filter(({ method }) => method === "PATCH").map(({ body }) => body),
    settled: () => waitFor(() => expect(app.queryClient.isMutating()).toBe(0)),
  };
}

describe("moving a task from Today", () => {
  it.each([
    {
      from: "Tasks",
      title: "Call the dentist",
      items: [
        "Edit task",
        "Move to tomorrow",
        "Move to another day",
        "Move to unplanned",
        "Delete task",
      ],
    },
    {
      from: "Tasks, for a done one",
      title: "Run 6 miles",
      items: [
        "Edit task",
        "Move to tomorrow",
        "Move to another day",
        "Move to unplanned",
        "Delete task",
      ],
    },
    {
      from: "Unplanned",
      title: "Renew the passport",
      items: [
        "Edit task",
        "Plan for today",
        "Move to tomorrow",
        "Move to another day",
        "Delete task",
      ],
    },
  ])("has a menu in each row of $from", async ({ title, items }) => {
    const { user } = await openMoves([run, dentist], [passport]);
    // The phone drops this part, since its menu has the same.
    expect(texts("list-row-after-wide")).toEqual(["Plan for today"]);

    await user.click(button(`Open the menu for ${title}`));

    const shown = await screen.findAllByRole("menuitem");
    expect(shown.map((item) => item.textContent)).toEqual(items);
  });

  it.each([
    {
      item: "Move to tomorrow",
      from: "Tasks",
      moving: lesson,
      sent: "2027-03-11",
      says: "Spanish lesson 14 moved to Thu 11 Mar.",
    },
    {
      item: "Move to unplanned",
      from: "Tasks",
      moving: lesson,
      sent: null,
      says: "Spanish lesson 14 moved to unplanned.",
    },
    {
      item: "Move to tomorrow",
      from: "Unplanned",
      moving: { ...lesson, day: null },
      sent: "2027-03-11",
      says: "Spanish lesson 14 moved to Thu 11 Mar.",
    },
  ])("says where a task went, and undoes it: $item from $from", async (row) => {
    const { from, moving, sent, says } = row;
    const isPlanned = moving.day !== null;
    const { user, pick, moves, settled } = await openMoves(
      isPlanned ? [moving, dentist] : [dentist],
      isPlanned ? [passport] : [moving, passport],
    );
    const other = isPlanned ? "Call the dentist" : "Renew the passport";

    await pick(moving.title, row.item);

    await waitFor(() => expect(toasts()).toEqual([says]));
    expect(titles(cardCalled(from))).toEqual([other]);
    await settled();

    await user.click(button("Undo move"));
    await waitFor(() => expect(titles(cardCalled(from))).toEqual([other, moving.title]));
    await settled();
    expect(titles(cardCalled(from))).toEqual([other, moving.title]);
    expect(moves()).toEqual([{ day: sent }, { day: moving.day }]);
    expect(toasts()).toEqual([]);
    expect(alerts()).toEqual([]);
  });

  it("moves one to the day picked in the dialog, which closes once that is saved", async () => {
    const { server, user, saveMove, pickDay, moves } = await openMoves([dentist, lesson]);
    const moved = held();
    server.answers["PATCH /api/tasks/11"] = moved.answer;

    const dialog = await pickDay("Spanish lesson 14", "Fri 12 Mar");
    expect(texts("field-label", dialog)).toEqual(["Day"]);
    expect(texts("dialog-actions", dialog)).toEqual(["CancelMove task"]);
    await user.click(button("Move task"));

    await waitFor(() => expect(titlesIn(0)).toEqual(["Call the dentist"]));
    expect(moves()).toEqual([{ day: "2027-03-12" }]);
    for (const name of ["Day, Fri 12 Mar", "Cancel", "Move task"]) {
      expect(button(name)).toHaveProperty("disabled", true);
    }
    await user.keyboard("{Escape}");
    expect(moveDialog()).not.toBeNull();
    expect(toasts()).toEqual([]);

    // It doesn't wait for the lists, which are read again after the answer.
    server.answers["/api/tasks"] = never;
    moved.release(saveMove(lesson, "2027-03-12"));
    await waitFor(() => expect(moveDialog()).toBeNull());
    await waitFor(() => expect(toasts()).toEqual(["Spanish lesson 14 moved to Fri 12 Mar."]));
    expect(titlesIn(0)).toEqual(["Call the dentist"]);
  });

  it("puts a task back and says why in the dialog alone when that day is refused", async () => {
    const { server, user, pickDay } = await openMoves([dentist, lesson]);
    const refused = held();
    server.answers["PATCH /api/tasks/1"] = refused.answer;

    const dialog = await pickDay("Call the dentist", "Mon 1 Mar");
    await user.click(button("Move task"));
    await waitFor(() => expect(titlesIn(0)).toEqual(["Spanish lesson 14"]));
    // With no new list from the server, only the screen itself can put it back.
    server.answers["/api/tasks"] = never;
    refused.release(frozen());

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("Call the dentist couldn't be moved. That day is frozen.");
    expect(all("dialog-body", dialog)[0]?.lastElementChild).toBe(alert);
    expect(all("error-message")).toEqual([alert]);
    expect(titlesIn(0)).toEqual(["Call the dentist", "Spanish lesson 14"]);
    expect(button("Move task")).toHaveProperty("disabled", false);
    expect(toasts()).toEqual([]);
  });

  it("puts a task back and says why in its card after a refused move from the menu", async () => {
    const { server, pick } = await openMoves([dentist, lesson]);
    const refused = held();
    server.answers["PATCH /api/tasks/1"] = refused.answer;

    await pick("Call the dentist", "Move to tomorrow");
    await waitFor(() => expect(titlesIn(0)).toEqual(["Spanish lesson 14"]));
    server.answers["/api/tasks"] = never;
    refused.release(frozen());

    const alert = await within(tasksCard()).findByRole("alert");
    expect(alert.textContent).toBe("Call the dentist couldn't be moved. That day is frozen.");
    const [list] = all("list", tasksCard());
    expect(list && alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(titlesIn(0)).toEqual(["Call the dentist", "Spanish lesson 14"]);
    expect(all("error-message")).toHaveLength(1);
    expect(toasts()).toEqual([]);
  });

  it.each([
    { name: "planned for today from the menu", moving: passport, sent: "2027-03-10" },
    { name: "left on today", moving: dentist, picked: "Wed 10 Mar", sent: "2027-03-10" },
    {
      name: "moved to yesterday and carried back by the server",
      moving: dentist,
      picked: "Tue 9 Mar",
      sent: "2027-03-09",
    },
  ])("shows no toast for a task $name", async ({ moving, picked, sent }) => {
    const { server, user, saveMove, pick, pickDay, moves, settled } = await openMoves(
      [lesson, dentist],
      [passport],
    );
    server.answers[`PATCH /api/tasks/${moving.id}`] = () => saveMove(moving, "2027-03-10");

    if (picked) {
      await pickDay(moving.title, picked);
      await user.click(button("Move task"));
      await waitFor(() => expect(moveDialog()).toBeNull());
    } else {
      await pick(moving.title, "Plan for today");
    }

    await waitFor(() => expect(moves()).toEqual([{ day: sent }]));
    await settled();
    expect(titles(tasksCard())).toContain(moving.title);
    expect(toasts()).toEqual([]);
  });

  it.each([
    { place: "the Tasks card", tasks: [lesson, dentist], leaves: false, shown: true },
    { place: "the empty state's card", tasks: [lesson], leaves: false, shown: true },
    { place: "no place once John is on Goals", tasks: [lesson], leaves: true, shown: false },
  ])("says why an undo was refused in $place", async ({ tasks, leaves, shown }) => {
    const { server, router, user, pick, moves, settled } = await openMoves(tasks);
    await pick("Spanish lesson 14", "Move to tomorrow");
    await waitFor(() => expect(toasts()).toHaveLength(1));
    await settled();
    server.answers["PATCH /api/tasks/11"] = frozen();
    server.answers["/api/goals"] = [];
    if (leaves) {
      await act(() => router.navigate({ to: "/goals" }));
      await screen.findByRole("heading", { level: 1, name: "Goals" });
    }

    await user.click(button("Undo move"));
    await waitFor(() => expect(moves()).toHaveLength(2));
    await settled();

    const says = "Spanish lesson 14 couldn't be moved. That day is frozen.";
    expect(texts("error-message")).toEqual(shown ? [says] : []);
    expect(texts("error-message", all("card")[0])).toEqual(shown ? [says] : []);
    expect(toasts()).toEqual([]);
  });
});

type User = ReturnType<typeof userEvent.setup>;

const finishedLessons: DeliverableWithState = {
  ...longRun,
  id: 35,
  title: "Finish lessons 1 to 10",
  finishedOn: "2027-03-05",
  state: "finished",
};
const finishedChapter = { ...finishedLessons, id: 36, title: "Chapter 2 draft" };

const editDialog = () => screen.queryByRole("dialog", { name: "Edit task" });
const titleField = () => screen.getByRole("textbox", { name: "Title" });
const select = (name: string) => screen.getByRole("combobox", { name });
const DELIVERABLE = "Deliverable (optional)";

/** Opens the "Edit task" dialog from the menu of a task's row. */
async function openEdit(user: User, title: string) {
  await user.click(button(`Open the menu for ${title}`));
  await user.click(await screen.findByRole("menuitem", { name: "Edit task" }));
  return screen.findByRole("dialog", { name: "Edit task" });
}

/** Opens a select by keyboard, moves to this option and picks it. Gives all that it listed. */
async function choose(user: User, name: string, option: string) {
  const focused = (title: string | null) =>
    waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("option", { name: title ?? "" })),
    );
  const picked = select(name).textContent;
  act(() => select(name).focus());
  await user.keyboard("{Enter}");
  await screen.findByRole("listbox");
  await focused(picked);
  const listed = screen.getAllByRole("option").map(({ textContent }) => textContent);
  const [from, to] = [listed.indexOf(picked), listed.indexOf(option)];
  for (let at = from; at !== to; at += Math.sign(to - from)) {
    await user.keyboard(to > from ? "{ArrowDown}" : "{ArrowUp}");
    await focused(listed[at + Math.sign(to - from)] ?? "");
  }
  await user.keyboard("{Enter}");
  await waitFor(() => expect(screen.queryByRole("listbox")).toBeNull());
  expect(select(name).textContent).toBe(option);
  return listed;
}

/** Picks "Pick a day", and then this day of March 2027. */
async function choosePickedDay(user: User, day: string) {
  await choose(user, "Day", "Pick a day");
  await user.click(button("Date, Wed 10 Mar"));
  await user.click(await screen.findByRole("button", { name: day }));
  await screen.findByRole("button", { name: `Date, ${day}` });
}

async function retitle(user: User, title: string) {
  await user.clear(titleField());
  await user.type(titleField(), title);
}

describe("editing a task from Today", () => {
  it.each([
    {
      name: "a planned task of a finished deliverable",
      editing: { ...lesson, deliverableId: finishedLessons.id },
      day: "Wed 10 Mar",
      date: "Date, Wed 10 Mar",
      deliverable: "Finish lessons 1 to 10",
      offers: ["None", "Complete a 10-mile run", "Finish lessons 1 to 10"],
    },
    {
      name: "an unplanned task of no deliverable",
      editing: { ...lesson, day: null },
      day: "No day",
      date: "Date, Wed 10 Mar",
      deliverable: "None",
      offers: ["None", "Complete a 10-mile run"],
    },
    {
      name: "a task of a day that the list doesn't name",
      editing: { ...lesson, day: "2027-03-12" },
      day: "Pick a day",
      date: "Date, Fri 12 Mar",
      deliverable: "None",
      offers: ["None", "Complete a 10-mile run"],
    },
  ])("asks for what there is to change, filled in, for $name", async (row) => {
    const { editing } = row;
    await openToday(
      editing.day === null ? [] : [editing],
      undefined,
      editing.day === null ? [editing] : [],
      [longRun, finishedLessons, finishedChapter],
    );
    const user = userEvent.setup();

    const dialog = await openEdit(user, editing.title);

    const picksDay = row.day === "Pick a day";
    const labels = ["Title", "Day", "Date", DELIVERABLE];
    expect(texts("field-label", dialog)).toEqual(
      picksDay ? labels : labels.filter((label) => label !== "Date"),
    );
    expect(texts("dialog-actions", dialog)).toEqual(["CancelSave task"]);
    expect(titleField()).toHaveProperty("value", "Spanish lesson 14");
    expect(select("Day").textContent).toBe(row.day);
    expect(select(DELIVERABLE).textContent).toBe(row.deliverable);
    expect(await choose(user, DELIVERABLE, "None")).toEqual(row.offers);

    expect(await choose(user, "Day", "Pick a day")).toEqual([
      "Wed 10 Mar",
      "Thu 11 Mar",
      "Pick a day",
      "No day",
    ]);
    expect(texts("field-label", dialog)).toEqual(labels);
    expect(button(row.date)).toBeTruthy();
  });

  it("sends only the new title and deliverable, and shows both once they are saved", async () => {
    const { server, user, saveEdit, moves } = await openMoves([dentist, lesson]);
    const edited = held();
    server.answers["PATCH /api/tasks/1"] = edited.answer;
    await openEdit(user, "Call the dentist");
    await retitle(user, " Call the physio ");
    await choose(user, DELIVERABLE, "Complete a 10-mile run");

    await user.click(button("Save task"));

    await waitFor(() => expect(button("Save task")).toHaveProperty("disabled", true));
    const controls = [titleField(), select("Day"), select(DELIVERABLE), button("Cancel")];
    for (const control of controls) {
      expect(control).toHaveProperty("disabled", true);
    }
    await user.keyboard("{Escape}");
    expect(editDialog()).not.toBeNull();
    expect(titlesIn(0)).toEqual(["Call the dentist", "Spanish lesson 14"]);
    const fields = { title: "Call the physio", deliverableId: longRun.id };
    expect(moves()).toEqual([fields]);

    edited.release(saveEdit(dentist, fields));
    await waitFor(() => expect(editDialog()).toBeNull());
    expect(titles(tasksCard())).toEqual(["Call the physio", "Spanish lesson 14"]);
    expect(texts("list-row-detail")).toEqual(["Complete a 10-mile run"]);
    expect(toasts()).toEqual([]);
  });

  it.each([
    {
      name: "an unplanned task to today",
      editing: passport,
      option: "Wed 10 Mar",
      sent: { day: "2027-03-10" },
      planned: ["Spanish lesson 14", "Renew the passport"],
      unplanned: [],
      says: [],
    },
    {
      name: "a planned task to no day",
      editing: dentist,
      option: "No day",
      sent: { day: null },
      planned: ["Spanish lesson 14"],
      unplanned: ["Call the dentist"],
      says: ["Call the dentist moved to unplanned."],
    },
    {
      name: "a planned task to another day, with a new title",
      editing: dentist,
      title: "Call the physio",
      picked: "Fri 12 Mar",
      sent: { title: "Call the physio", day: "2027-03-12" },
      planned: ["Spanish lesson 14"],
      unplanned: [],
      says: ["Call the physio moved to Fri 12 Mar."],
      undone: ["Spanish lesson 14", "Call the physio"],
    },
    {
      name: "a task to yesterday, which the server carries back",
      editing: dentist,
      picked: "Tue 9 Mar",
      answered: "2027-03-10",
      sent: { day: "2027-03-09" },
      planned: ["Call the dentist", "Spanish lesson 14"],
      unplanned: [],
      says: [],
    },
    {
      name: "only a new title, for a task moved elsewhere meanwhile",
      editing: dentist,
      title: "Call the physio",
      answered: "2027-03-12",
      sent: { title: "Call the physio" },
      planned: ["Spanish lesson 14"],
      unplanned: [],
      says: [],
    },
  ])("shows the task where the server put it: $name", async (row) => {
    const { editing, title, option, picked, answered, undone } = row;
    const { server, user, saveMove, moves, settled } = await openMoves(
      editing.day === null ? [lesson] : [dentist, lesson],
      editing.day === null ? [editing] : [],
    );
    if (answered) {
      server.answers[`PATCH /api/tasks/${editing.id}`] = () => saveMove(editing, answered);
    }
    await openEdit(user, editing.title);
    if (title) {
      await retitle(user, title);
    }
    if (option) {
      await choose(user, "Day", option);
    }
    if (picked) {
      await choosePickedDay(user, picked);
    }

    await user.click(button("Save task"));

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(moves()).toEqual([row.sent]);
    expect(titles(tasksCard())).toEqual(row.planned);
    expect(unplannedHeading() ? titles(unplannedCard()) : []).toEqual(row.unplanned);
    expect(toasts()).toEqual(row.says);

    if (undone) {
      await user.click(button("Undo move"));
      await waitFor(() => expect(titles(tasksCard())).toEqual(undone));
      await settled();
      expect(titles(tasksCard())).toEqual(undone);
      expect(moves()).toEqual([row.sent, { day: editing.day }]);
    }
  });

  it.each([
    { name: "says what is missing, with a title of only spaces", title: "   ", closes: false },
    { name: "closes, with nothing changed", title: " Call the dentist ", closes: true },
  ])("sends nothing and $name", async ({ title, closes }) => {
    const { user, moves } = await openMoves([dentist]);
    const dialog = await openEdit(user, "Call the dentist");
    await retitle(user, title);
    expect(texts("field-error", dialog)).toEqual([]);

    await user.click(button("Save task"));

    if (closes) {
      await waitFor(() => expect(editDialog()).toBeNull());
    } else {
      await waitFor(() => expect(texts("field-error", dialog)).toEqual(["Enter a title."]));
      expect(editDialog()).not.toBeNull();
    }
    expect(moves()).toEqual([]);
  });

  it("keeps what was typed and says why in the dialog alone when the server refuses", async () => {
    const { server, user, moves } = await openMoves([dentist, lesson]);
    server.answers["PATCH /api/tasks/1"] = frozen();
    const dialog = await openEdit(user, "Call the dentist");
    await retitle(user, "Call the physio");
    await choosePickedDay(user, "Mon 1 Mar");
    await choose(user, DELIVERABLE, "Complete a 10-mile run");
    await user.click(button("Save task"));

    const alert = await within(dialog).findByRole("alert");
    expect(alert.textContent).toBe("Call the dentist couldn't be changed. That day is frozen.");
    expect(all("dialog-body", dialog)[0]?.lastElementChild).toBe(alert);
    expect(all("error-message")).toEqual([alert]);
    expect(moves()).toHaveLength(1);
    expect(titleField()).toHaveProperty("value", "Call the physio");
    expect(select("Day").textContent).toBe("Pick a day");
    expect(button("Date, Mon 1 Mar")).toBeTruthy();
    expect(select(DELIVERABLE).textContent).toBe("Complete a 10-mile run");
    expect(button("Save task")).toHaveProperty("disabled", false);
    expect(titlesIn(0)).toEqual(["Call the dentist", "Spanish lesson 14"]);
    expect(toasts()).toEqual([]);
  });

  it("puts the old title back after a save with no answer, which may have been saved", async () => {
    const { server, user, saveEdit, moves } = await openMoves([dentist]);
    server.answers["PATCH /api/tasks/1"] = new TypeError("Failed to fetch");
    await openEdit(user, "Call the dentist");
    await retitle(user, "Call the physio");
    await user.click(button("Save task"));
    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await waitFor(() => expect(editDialog()).toBeNull());

    server.answers["PATCH /api/tasks/1"] = ({ body }: StubRequest) =>
      saveEdit(dentist, body as EditTask);
    await user.click(button("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Edit task" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer when you changed Call the dentist. The list shows whether it was saved.",
    );
    await retitle(user, "Call the dentist");
    await user.click(button("Save task"));

    await waitFor(() => expect(editDialog()).toBeNull());
    expect(moves()).toEqual([{ title: "Call the physio" }, { title: "Call the dentist" }]);
  });
});

/** A snapshot of Wed 10 Mar that isn't frozen yet, with nothing on it. */
const todaySoFar: DailySnapshot = {
  kind: "daily",
  periodStart: "2027-03-10",
  isFrozen: false,
  freezesAt: freezesAt("2027-03-10").toISOString(),
  content: {
    counts: { planned: 0, done: 0, carriedOver: 0, movedByHand: 0, deliverablesFinished: 0 },
    tasks: [],
    deliverablesFinished: [],
  },
};

/** Opens Today with two tasks in each card, to delete one of them, and a goal at the side. */
async function openToDelete() {
  const app = await openMoves([dentist, lesson], [passport, partner], undefined, [marathon]);
  return {
    ...app,
    /** Picks "Delete task" on a row, and gives the confirmation that it opens. */
    askToDelete: async (title: string) => {
      await app.pick(title, "Delete task");
      return screen.findByRole("alertdialog", { name: "Delete this task?" });
    },
    closed: () => waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull()),
    writes: () => app.server.requests.filter(({ method }) => method !== "GET"),
  };
}

describe("deleting a task from Today", () => {
  const before = {
    Tasks: ["Call the dentist", "Spanish lesson 14"],
    Unplanned: ["Renew the passport", "Find a Spanish conversation partner"],
  };
  const shown = () => ({ Tasks: titles(tasksCard()), Unplanned: titles(unplannedCard()) });

  it("asks first, and sends nothing on Cancel or Escape", async () => {
    const { user, askToDelete, closed, writes } = await openToDelete();

    for (const leave of [() => user.click(button("Cancel")), () => user.keyboard("{Escape}")]) {
      const question = await askToDelete("Call the dentist");
      expect(texts("confirmation-text", question)).toEqual([
        "Call the dentist will be deleted. Past snapshots do not change.",
      ]);
      await leave();
      await closed();
      expect(shown()).toEqual(before);
      expect(writes()).toEqual([]);
    }
  });

  it.each([
    {
      card: "Tasks" as const,
      deleted: dentist,
      left: { ...before, Tasks: ["Spanish lesson 14"] },
      lists: taskLists([lesson], [passport, partner]),
    },
    {
      card: "Unplanned" as const,
      deleted: passport,
      left: { ...before, Unplanned: ["Find a Spanish conversation partner"] },
      lists: taskLists([dentist, lesson], [partner]),
    },
  ])("takes a row out of $card once the server has deleted its task", async (row) => {
    const { deleted, left, lists } = row;
    const { server, queryClient, user, askToDelete, closed, writes, settled } =
      await openToDelete();
    // Another screen has read today's snapshot so far.
    const snapshotKey = snapshotQueries.daily("2027-03-10").queryKey;
    queryClient.setQueryData(snapshotKey, todaySoFar);
    const answer = held();
    server.answers[`DELETE /api/tasks/${deleted.id}`] = answer.answer;
    const reads = () =>
      ["/api/deliverables", "/api/goals"].map(
        (read) => server.requests.filter(({ path }) => path === read).length,
      );

    await askToDelete(deleted.title);
    await user.click(button("Delete task"));
    await closed();
    await waitFor(() =>
      expect(writes()).toEqual([
        { method: "DELETE", path: `/api/tasks/${deleted.id}`, search: "", body: undefined },
      ]),
    );
    expect(shown()).toEqual(before);
    expect(reads()).toEqual([1, 1]);

    server.answers["/api/tasks"] = lists;
    answer.release(204);
    await waitFor(() => expect(shown()).toEqual(left));
    await settled();
    expect(reads()).toEqual([2, 2]);
    expect(queryClient.getQueryState(snapshotKey)?.isInvalidated).toBe(true);
    expect(writes()).toHaveLength(1);
    expect(alerts()).toEqual([]);
  });

  it.each([
    { name: "Tasks" as const, refused: dentist },
    { name: "Unplanned" as const, refused: passport },
  ])("keeps the row and says why in $name when the server refuses", async ({ name, refused }) => {
    const { server, user, askToDelete, settled } = await openToDelete();
    const refusal: ApiError = { error: "Something went wrong on the server.", code: "internal" };
    server.answers[`DELETE /api/tasks/${refused.id}`] = Response.json(refusal, { status: 500 });

    await askToDelete(refused.title);
    await user.click(button("Delete task"));

    const alert = await within(cardCalled(name)).findByRole("alert");
    expect(alert.textContent).toBe(
      `${refused.title} couldn't be deleted. Something went wrong on the server.`,
    );
    const [list] = all("list", cardCalled(name));
    expect(list && alert.compareDocumentPosition(list)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await settled();
    expect(alerts()).toHaveLength(1);
    expect(shown()).toEqual(before);
  });
});
