import type { ApiError, WorkSession } from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderApp } from "../test/renderApp.tsx";

const path = "/api/work-sessions";

/** A time on Thu 14 Jan, or on another day of that month. */
const at = (hours: number, minutes: number, seconds = 0, date = 14) =>
  new Date(2027, 0, date, hours, minutes, seconds);

/** A made-up session, which runs when it has no end. */
const session = (id: number, start: Date, end?: Date): WorkSession => ({
  id,
  startedAt: start.toISOString(),
  endedAt: end?.toISOString() ?? null,
});

const morning = session(1, at(8, 2), at(11, 37));
const afternoon = session(2, at(13, 5), at(17, 50));
const running = session(2, at(13, 5));

async function openWork(sessions: WorkSession[], now: Date | (() => Date) = at(14, 42)) {
  const app = renderApp({ path: "/work", now, answers: { [path]: sessions } });
  await screen.findByRole("heading", { level: 1, name: "Work" });
  return app;
}

function clockCard(): HTMLElement {
  const card = document.querySelector<HTMLElement>('[data-slot="time-clock"]');
  if (!card) {
    throw new Error("no clock on the page");
  }
  return card;
}

/** What the clock card says, and whether its status is a label with an icon or plain text. */
function clock() {
  const card = clockCard();
  const [value, label] = [...card.querySelectorAll('[data-slot="figure"] > span')].map(
    ({ textContent }) => textContent,
  );
  return {
    status: card.querySelector('[data-slot="time-clock-status"]')?.textContent,
    hasLabel: card.querySelector('[data-slot="status-label"]') !== null,
    value,
    label,
    buttons: within(card)
      .getAllByRole("button")
      .map(({ textContent }) => textContent),
  };
}

/** What the card of today's sessions says: its caption, and its rows or the sentence in their place. */
function sessionsCard() {
  const heading = screen.getByRole("heading", { level: 2, name: "Today's sessions" });
  const card = heading.closest("section") ?? heading;
  const textIn = (part: Element, slot: string) =>
    part.querySelector(`[data-slot="${slot}"]`)?.textContent ?? null;
  return {
    caption: textIn(card, "card-caption"),
    empty: textIn(card, "empty-state"),
    rows: [...card.querySelectorAll('[data-slot="list-row"]')].map((row) => {
      const after = row.querySelectorAll('[data-slot="list-row-after"] > *');
      return {
        title: textIn(row, "list-row-title"),
        detail: textIn(row, "list-row-detail"),
        // In their order, since the status comes before the length.
        after: [...after].map((part) => [part.getAttribute("data-slot"), part.textContent]),
      };
    }),
  };
}

const runningLabel = ["status-label", "Running"];
const lengthOf = (text: string) => ["list-row-value", text];

const button = () => within(clockCard()).getByRole<HTMLButtonElement>("button");

afterEach(() => {
  vi.useRealTimers();
});

describe("the Work screen", () => {
  it.each([
    {
      state: "a running session after a finished one",
      sessions: [morning, running],
      now: at(14, 42),
      shows: {
        status: "Clocked in since 13:05",
        hasLabel: true,
        value: "1h 37m",
        label: "this session · 5h 12m today",
        buttons: ["Clock out"],
      },
      lists: {
        caption: "2 sessions",
        empty: null,
        rows: [
          { title: "08:02 to 11:37", detail: null, after: [lengthOf("3h 35m")] },
          { title: "13:05 to now", detail: null, after: [runningLabel, lengthOf("1h 37m")] },
        ],
      },
    },
    {
      state: "a session that runs since an earlier day",
      sessions: [session(1, at(22, 10, 0, 13))],
      now: at(14, 42),
      shows: {
        status: "Clocked in since Wed 13 Jan, 22:10",
        hasLabel: true,
        value: "16h 32m",
        label: "this session · 14h 42m today",
        buttons: ["Clock out"],
      },
      lists: {
        caption: "1 session",
        empty: null,
        rows: [
          {
            title: "Wed 13 Jan, 22:10 to now",
            detail: "14h 42m of it today",
            after: [runningLabel, lengthOf("16h 32m")],
          },
        ],
      },
    },
    {
      state: "a finished session that began on an earlier day",
      sessions: [session(1, at(22, 10, 0, 13), at(1, 30))],
      now: at(14, 42),
      shows: {
        status: "Clocked out at 01:30",
        hasLabel: false,
        value: "1h 30m",
        label: "worked today, in 1 session",
        buttons: ["Clock in"],
      },
      lists: {
        caption: "1 session",
        empty: null,
        rows: [
          {
            title: "Wed 13 Jan, 22:10 to 01:30",
            detail: "1h 30m of it today",
            after: [lengthOf("3h 20m")],
          },
        ],
      },
    },
    {
      state: "two finished sessions, the one that ended last first",
      sessions: [afternoon, morning],
      now: at(18, 0),
      shows: {
        status: "Clocked out at 17:50",
        hasLabel: false,
        value: "8h 20m",
        label: "worked today, in 2 sessions",
        buttons: ["Clock in"],
      },
      // The order is the server's, which gives them by start.
      lists: {
        caption: "2 sessions",
        empty: null,
        rows: [
          { title: "13:05 to 17:50", detail: null, after: [lengthOf("4h 45m")] },
          { title: "08:02 to 11:37", detail: null, after: [lengthOf("3h 35m")] },
        ],
      },
    },
    {
      state: "one finished session",
      sessions: [morning],
      now: at(12, 0),
      shows: {
        status: "Clocked out at 11:37",
        hasLabel: false,
        value: "3h 35m",
        label: "worked today, in 1 session",
        buttons: ["Clock in"],
      },
      lists: {
        caption: "1 session",
        empty: null,
        rows: [{ title: "08:02 to 11:37", detail: null, after: [lengthOf("3h 35m")] }],
      },
    },
    {
      state: "no session",
      sessions: [],
      now: at(8, 0),
      shows: {
        status: "Not clocked in",
        hasLabel: false,
        value: "–",
        label: "no sessions today",
        buttons: ["Clock in"],
      },
      lists: { caption: null, empty: "No sessions today.", rows: [] },
    },
  ])("shows $state", async ({ sessions, now, shows, lists }) => {
    const { server } = await openWork(sessions, now);

    expect(clock()).toEqual(shows);
    expect(sessionsCard()).toEqual(lists);
    expect(screen.getByText("Thu 14 Jan")).toBeTruthy();
    expect(server.requests.map(({ path, search }) => path + search)).toEqual([
      `${path}?day=2027-01-14`,
    ]);
  });

  it("shows a clock in and a clock out on another device within 10 seconds", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openWork([]);
    expect(clock().status).toBe("Not clocked in");

    server.answers[path] = [running];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(clock()).toMatchObject({ status: "Clocked in since 13:05", value: "1h 37m" });

    server.answers[path] = [session(2, at(13, 5), at(14, 41))];
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    expect(clock()).toMatchObject({ status: "Clocked out at 14:41", value: "1h 36m" });
  });

  it("counts a new minute within a second, so that two devices show the same", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let now = at(14, 41, 59);
    await openWork([running], () => now);
    expect(clock().value).toBe("1h 36m");
    expect(sessionsCard().rows[0]?.after).toEqual([runningLabel, lengthOf("1h 36m")]);

    now = at(14, 42);
    await act(() => vi.advanceTimersByTimeAsync(1_000));

    expect(clock().value).toBe("1h 37m");
    expect(sessionsCard().rows[0]?.after).toEqual([runningLabel, lengthOf("1h 37m")]);
  });

  const clockIn = {
    press: "Clock in",
    write: `POST ${path}/clock-in`,
    before: [morning],
    after: [morning, session(2, at(14, 42))],
    status: "Clocked in since 14:42",
    next: "Clock out",
    nextWrite: `POST ${path}/clock-out`,
  };
  const clockOut = {
    press: "Clock out",
    write: `POST ${path}/clock-out`,
    before: [running],
    after: [session(2, at(13, 5), at(14, 42))],
    status: "Clocked out at 14:42",
    next: "Clock in",
    nextWrite: `POST ${path}/clock-in`,
  };

  it.each([clockIn, clockOut])("saves $press, with the button off meanwhile", async (row) => {
    const { server } = await openWork(row.before);
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.answers[row.write] = async () => {
      await held;
      server.answers[path] = row.after;
      return row.after.at(-1);
    };

    await userEvent.click(button());
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(button().textContent).toBe(row.press);
    release();

    await waitFor(() => expect(button().disabled).toBe(false));
    expect(clock()).toMatchObject({ status: row.status, buttons: [row.next] });
    expect(
      server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`),
    ).toEqual([row.write]);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([clockIn, clockOut])("takes a double press of $press as one", async (row) => {
    const { server, queryClient } = await openWork(row.before);
    server.answers[row.write] = () => {
      server.answers[path] = row.after;
      return row.after.at(-1);
    };
    server.answers[row.nextWrite] = row.after.at(-1);

    await userEvent.click(button());
    await waitFor(() => {
      expect(button().textContent).toBe(row.next);
      expect(queryClient.isMutating()).toBe(0);
    });
    await userEvent.click(button());

    await waitFor(() => expect(button().disabled).toBe(false));
    expect(
      server.requests
        .filter(({ method }) => method !== "GET")
        .map(({ method, path }) => `${method} ${path}`),
    ).toEqual([row.write]);
  });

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
    later: [morning, session(2, at(14, 42), at(14, 50))],
    laterStatus: "Clocked out at 14:50",
  };
  const refusedOut = {
    ...clockOut,
    ...refused("You are not clocked in.", "not_clocked_in"),
    later: [session(2, at(13, 5), at(14, 42)), session(3, at(14, 50))],
    laterStatus: "Clocked in since 14:50",
  };
  const failing = [
    refusedIn,
    refusedOut,
    { ...refusedIn, ...unanswered("clocked in") },
    { ...refusedOut, ...unanswered("clocked out") },
  ];

  it.each(failing)(
    "takes the line away once the clock changes again, after $press when $how",
    async (row) => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const { server } = await openWork(row.before);
      server.answers[row.write] = () => {
        server.answers[path] = row.after;
        return row.answer;
      };
      await userEvent.click(button());
      if (row.answer instanceof Error) {
        await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
        await userEvent.click(screen.getByRole("button", { name: "Try again" }));
      }
      await screen.findByRole("alert");

      // Reading the same again leaves it there.
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(screen.getByRole("alert").textContent).toBe(row.says);

      server.answers[path] = row.later;
      await act(() => vi.advanceTimersByTimeAsync(10_000));
      expect(clock().status).toBe(row.laterStatus);
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each([refusedIn, refusedOut])(
    "leaves no line when the clock has changed back already, after $press when $how",
    async (row) => {
      const { server } = await openWork(row.before);
      server.answers[row.write] = () => {
        server.answers[path] = row.later;
        return row.answer;
      };

      await userEvent.click(button());

      await waitFor(() => expect(clock().status).toBe(row.laterStatus));
      await waitFor(() => expect(button().disabled).toBe(false));
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it.each(failing)("says why until the next press, after $press when $how", async (row) => {
    const { server } = await openWork(row.before);
    server.answers[row.write] = () => {
      server.answers[path] = row.after;
      return row.answer;
    };

    await userEvent.click(button());
    if (row.answer instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    const header = document.querySelector('[data-slot="page-header"]');
    expect(header?.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(alert.compareDocumentPosition(clockCard())).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    await waitFor(() => expect(button().disabled).toBe(false));
    expect(clock()).toMatchObject({ status: row.status, buttons: [row.next] });

    server.answers[row.nextWrite] = () => new Promise(() => {});
    await userEvent.click(button());
    await waitFor(() => expect(button().disabled).toBe(true));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

type User = ReturnType<typeof userEvent.setup>;

/** What is filled in, with a day as the picker shows it. What is left out stays as it is. */
type Filled = { startDay?: string; startTime?: string; endDay?: string; endTime?: string };

const named = (name: string) => screen.getByRole<HTMLButtonElement>("button", { name });
const timeField = (label: string) => screen.getByLabelText<HTMLInputElement>(label);
const addDialog = () => screen.queryByRole("dialog", { name: "Add session" });
const toasts = () =>
  [...document.querySelectorAll('[data-slot="toast"] p')].map(({ textContent }) => textContent);

/** The button that shows the day of a date picker, whichever day that is. */
const dayField = (label: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name: new RegExp(`^${label}, `) });

/** What the four fields hold. */
const shown = () => ({
  startDay: dayField("Start day").textContent,
  startTime: timeField("Start time").value,
  endDay: dayField("End day").textContent,
  endTime: timeField("End time").value,
});

const afresh = { startDay: "Thu 14 Jan", startTime: "", endDay: "Thu 14 Jan", endTime: "" };

async function pickDay(user: User, label: string, day: string) {
  await user.click(dayField(label));
  await user.click(await screen.findByRole("button", { name: day }));
  await screen.findByRole("button", { name: `${label}, ${day}` });
}

async function fill(user: User, { startDay, startTime, endDay, endTime }: Filled) {
  if (startDay) {
    await pickDay(user, "Start day", startDay);
  }
  if (startTime) {
    await user.type(timeField("Start time"), startTime);
  }
  if (endDay) {
    await pickDay(user, "End day", endDay);
  }
  if (endTime) {
    await user.type(timeField("End time"), endTime);
  }
}

/** Opens Work on Thu 14 Jan, 14:42, with one session, and then the dialog that adds another. */
async function openAddSession() {
  const app = await openWork([morning]);
  const user = userEvent.setup();
  const open = async () => {
    await user.click(named("Add session"));
    return screen.findByRole("dialog", { name: "Add session" });
  };
  const posts = () => app.server.requests.filter(({ method }) => method === "POST");
  return { ...app, user, open, dialog: await open(), posts };
}

describe("adding a session", () => {
  it("waits for the answer, then shows it in the list and in today's total", async () => {
    const { user, server, dialog, posts } = await openAddSession();
    const added = session(2, at(6, 0), at(6, 30));
    let answer = () => {};
    server.answers[`POST ${path}`] = () =>
      new Promise((resolve) => {
        answer = () => {
          server.answers[path] = [added, morning];
          resolve(Response.json(added, { status: 201 }));
        };
      });

    const labels = [...dialog.querySelectorAll('[data-slot="field-label"]')];
    expect(labels.map(({ textContent }) => textContent)).toEqual([
      "Start day",
      "Start time",
      "End day",
      "End time",
    ]);
    expect(shown()).toEqual(afresh);

    await fill(user, { startTime: "06:00", endTime: "06:30" });
    await user.click(named("Add session"));

    await waitFor(() => expect(named("Add session").disabled).toBe(true));
    // What is changed now would be lost when the answer closes the dialog.
    for (const control of [
      dayField("Start day"),
      timeField("Start time"),
      dayField("End day"),
      timeField("End time"),
      named("Cancel"),
    ]) {
      expect(control.disabled).toBe(true);
    }

    answer();
    await waitFor(() => expect(addDialog()).toBeNull());
    expect(sessionsCard()).toEqual({
      caption: "2 sessions",
      empty: null,
      rows: [
        { title: "06:00 to 06:30", detail: null, after: [lengthOf("0h 30m")] },
        { title: "08:02 to 11:37", detail: null, after: [lengthOf("3h 35m")] },
      ],
    });
    expect(clock()).toMatchObject({ value: "4h 05m", label: "worked today, in 2 sessions" });
    expect(posts().map(({ path, body }) => [path, body])).toEqual([
      [path, { startedAt: added.startedAt, endedAt: added.endedAt }],
    ]);
    expect(toasts()).toEqual([]);
  });

  it("moves the end day with the start day while the two are the same", async () => {
    const { user } = await openAddSession();

    await pickDay(user, "Start day", "Tue 12 Jan");
    expect(shown()).toMatchObject({ startDay: "Tue 12 Jan", endDay: "Tue 12 Jan" });

    await pickDay(user, "End day", "Wed 13 Jan");
    await pickDay(user, "Start day", "Mon 11 Jan");
    expect(shown()).toMatchObject({ startDay: "Mon 11 Jan", endDay: "Wed 13 Jan" });
  });

  const noStart = ["Start time", "Enter a start time."];
  const noEnd = ["End time", "Enter an end time."];
  const endFirst = ["End time", "A session can't end before it starts."];

  it.each<{ name: string; filled: Filled; errors: string[][] }>([
    { name: "no times", filled: {}, errors: [noStart, noEnd] },
    { name: "no start time", filled: { endTime: "06:30" }, errors: [noStart] },
    { name: "no end time", filled: { startTime: "06:00" }, errors: [noEnd] },
    {
      name: "an end earlier that day",
      filled: { startTime: "06:30", endTime: "06:00" },
      errors: [endFirst],
    },
    {
      name: "an end on the day before",
      filled: { startTime: "06:00", endDay: "Wed 13 Jan", endTime: "06:30" },
      errors: [endFirst],
    },
  ])("says what is wrong and sends nothing, with $name", async ({ filled, errors }) => {
    const { user, dialog, posts } = await openAddSession();
    const errorsShown = () =>
      [...dialog.querySelectorAll('[data-slot="field-error"]')].map((error) => [
        error.closest('[data-slot="field"]')?.querySelector("label")?.textContent,
        error.textContent,
      ]);
    await fill(user, filled);
    expect(errorsShown()).toEqual([]);

    await user.click(named("Add session"));

    await waitFor(() => expect(errorsShown()).toEqual(errors));
    expect(posts()).toEqual([]);
    expect(addDialog()).not.toBeNull();
  });

  it.each<{ refusal: ApiError; endTime: string }>([
    {
      refusal: { error: "This session overlaps another one.", code: "session_overlap" },
      endTime: "09:00",
    },
    {
      refusal: { error: "A session can't be in the future.", code: "session_in_future" },
      endTime: "23:00",
    },
  ])("keeps what was typed when the server says: $refusal.error", async ({ refusal, endTime }) => {
    const { user, server, open, dialog } = await openAddSession();
    server.answers[`POST ${path}`] = Response.json(refusal, { status: 409 });
    const filled = { startDay: "Wed 13 Jan", startTime: "22:00", endDay: "Thu 14 Jan", endTime };
    await fill(user, filled);
    await user.click(named("Add session"));

    expect((await within(dialog).findByRole("alert")).textContent).toBe(refusal.error);
    expect(shown()).toEqual(filled);

    await user.click(named("Cancel"));
    await waitFor(() => expect(addDialog()).toBeNull());
    await open();
    expect(shown()).toEqual(afresh);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("makes way for the unreachable screen, and is back with what was typed", async () => {
    const { user, server } = await openAddSession();
    server.answers[`POST ${path}`] = new TypeError("Failed to fetch");
    await fill(user, { startTime: "06:00", endTime: "06:30" });
    await user.click(named("Add session"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await waitFor(() => expect(addDialog()).toBeNull());

    await user.click(named("Try again"));
    const dialog = await screen.findByRole("dialog", { name: "Add session" });
    expect(shown()).toEqual({ ...afresh, startTime: "06:00", endTime: "06:30" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this session may already be saved. Check the list before you add it again.",
    );
  });

  it.each<{ name: string; filled: Filled; added: WorkSession; listed: boolean; says: string[] }>([
    {
      name: "one day before today",
      filled: { startDay: "Wed 13 Jan", startTime: "09:00", endTime: "10:00" },
      added: session(2, at(9, 0, 0, 13), at(10, 0, 0, 13)),
      listed: false,
      says: ["Session added on Wed 13 Jan."],
    },
    {
      name: "two days before today",
      filled: {
        startDay: "Tue 12 Jan",
        startTime: "22:00",
        endDay: "Wed 13 Jan",
        endTime: "01:30",
      },
      added: session(2, at(22, 0, 0, 12), at(1, 30, 0, 13)),
      listed: false,
      says: ["Session added on Tue 12 Jan."],
    },
    {
      name: "yesterday and today",
      filled: {
        startDay: "Wed 13 Jan",
        startTime: "22:00",
        endDay: "Thu 14 Jan",
        endTime: "01:30",
      },
      added: session(2, at(22, 0, 0, 13), at(1, 30)),
      listed: true,
      says: [],
    },
  ])("says where a session went that isn't in the list, on $name", async (row) => {
    const { user, server, posts } = await openAddSession();
    server.answers[`POST ${path}`] = () => {
      server.answers[path] = row.listed ? [row.added, morning] : [morning];
      return Response.json(row.added, { status: 201 });
    };
    await fill(user, row.filled);
    await user.click(named("Add session"));

    await waitFor(() => expect(addDialog()).toBeNull());
    await waitFor(() => expect(toasts()).toEqual(row.says));
    expect(sessionsCard().rows).toHaveLength(row.listed ? 2 : 1);
    expect(posts().map(({ body }) => body)).toEqual([
      { startedAt: row.added.startedAt, endedAt: row.added.endedAt },
    ]);
  });
});
