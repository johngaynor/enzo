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
    buttons: within(screen.getByRole("main"))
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
