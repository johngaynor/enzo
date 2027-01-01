import type { ApiError, Export, OnOff, Setting, TaskWithHistory } from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Density, type Mode, saveDensity, saveMode, startLook } from "../look.ts";
import { type Answers, renderApp, type StubRequest } from "../test/renderApp.tsx";

const html = document.documentElement;

/** This device's storage. Node's own `localStorage` can hide jsdom's, so the tests bring one. */
function stubStorage() {
  const values = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  });
  return values;
}

/** The device's own mode, which jsdom doesn't have. */
function stubDevice(dark: boolean) {
  vi.stubGlobal("matchMedia", (media: string) => ({
    matches: media === "(prefers-color-scheme: dark)" && dark,
    addEventListener: () => {},
  }));
}

const SETTINGS = "/api/settings";
const PUT_COUNT = "PUT /api/settings/show-carry-over-count";

/** What the server answers about the carry-over count: the setting alone, and every setting. */
const count = (value: OnOff): Setting => ({ name: "show-carry-over-count", value });
const settings = (value: OnOff) => [count(value)];

/** When a backup was made at 02:00 on a day, in local time as the screen shows it. */
const madeAt = (year: number, month: number, day: number) =>
  new Date(year, month, day, 2, 0).toISOString();

async function openSettings({
  lastBackupAt = madeAt(2027, 2, 10),
  now,
  value = "on",
  answers = {},
}: {
  lastBackupAt?: string | null;
  now?: Date;
  value?: OnOff;
  /** What the server answers besides the last backup and the setting, or in place of them. */
  answers?: Answers;
} = {}) {
  const app = renderApp({
    path: "/settings",
    now,
    answers: { "/api/backups": { lastBackupAt }, [SETTINGS]: settings(value), ...answers },
  });
  await screen.findByRole("heading", { level: 1, name: "Settings" });
  return app;
}

const cardOf = (title: string) =>
  screen.getByRole("heading", { level: 2, name: title }).closest<HTMLElement>('[data-slot="card"]');

const rowsOf = (card: HTMLElement | null) => [
  ...(card?.querySelectorAll('[data-slot="setting-row"]') ?? []),
];

const textOf = (row: Element | undefined, slot: string) =>
  row?.querySelector(`[data-slot="${slot}"]`)?.textContent;

const choices = (setting: string) =>
  within(screen.getByRole("group", { name: setting })).getAllByRole("button");

const picked = (setting: string) =>
  choices(setting)
    .filter((choice) => choice.getAttribute("aria-pressed") === "true")
    .map((choice) => choice.textContent);

let values: Map<string, string>;

beforeEach(() => {
  values = stubStorage();
  stubDevice(false);
});

// `look.ts` keeps the choice in memory, so it would reach the next test.
afterEach(() => {
  saveMode("dark");
  saveDensity("compact");
});

describe("the look", () => {
  it("shows both settings in one card, dark and compact when nothing is saved", async () => {
    await openSettings();

    expect(screen.getByText("Enzo version 1")).toBeDefined();
    expect(screen.queryByText("Nothing to show here yet.")).toBeNull();

    const card = cardOf("Look");
    expect(card?.closest('[data-slot="card-stack"]')).not.toBeNull();

    expect(
      rowsOf(card).map((row) => ({
        name: textOf(row, "setting-row-name"),
        caption: textOf(row, "setting-row-caption"),
        group: row.querySelector('[role="group"]')?.getAttribute("aria-label"),
      })),
    ).toEqual([
      {
        name: "Mode",
        caption: "Dark, light, or whatever this device is set to.",
        group: "Mode",
      },
      {
        name: "Density",
        caption: "Compact fits more rows. Touch targets stay 44px on a phone either way.",
        group: "Density",
      },
    ]);

    const labels = (setting: string) => choices(setting).map((choice) => choice.textContent);
    expect(labels("Mode")).toEqual(["System", "Dark", "Light"]);
    expect(labels("Density")).toEqual(["Compact", "Comfortable"]);
    expect(picked("Mode")).toEqual(["Dark"]);
    expect(picked("Density")).toEqual(["Compact"]);
  });

  it.each<{
    press: string;
    deviceDark: boolean;
    from: { mode: Mode; density: Density };
    shown: { mode: string; density: string };
    page: { dark: boolean; density: Density };
    saved: [key: string, value: string];
  }>([
    {
      press: "System",
      deviceDark: false,
      from: { mode: "dark", density: "compact" },
      shown: { mode: "System", density: "Compact" },
      page: { dark: false, density: "compact" },
      saved: ["enzo-mode", "system"],
    },
    {
      press: "System",
      deviceDark: true,
      from: { mode: "light", density: "comfortable" },
      shown: { mode: "System", density: "Comfortable" },
      page: { dark: true, density: "comfortable" },
      saved: ["enzo-mode", "system"],
    },
    {
      press: "Dark",
      deviceDark: false,
      from: { mode: "light", density: "comfortable" },
      shown: { mode: "Dark", density: "Comfortable" },
      page: { dark: true, density: "comfortable" },
      saved: ["enzo-mode", "dark"],
    },
    {
      press: "Light",
      deviceDark: true,
      from: { mode: "system", density: "compact" },
      shown: { mode: "Light", density: "Compact" },
      page: { dark: false, density: "compact" },
      saved: ["enzo-mode", "light"],
    },
    {
      press: "Compact",
      deviceDark: false,
      from: { mode: "light", density: "comfortable" },
      shown: { mode: "Light", density: "Compact" },
      page: { dark: false, density: "compact" },
      saved: ["enzo-density", "compact"],
    },
    {
      press: "Comfortable",
      deviceDark: false,
      from: { mode: "dark", density: "compact" },
      shown: { mode: "Dark", density: "Comfortable" },
      page: { dark: true, density: "comfortable" },
      saved: ["enzo-density", "comfortable"],
    },
  ])(
    "changes the page at once and saves $press, device dark: $deviceDark",
    async ({ press, deviceDark, from, shown, page, saved: [key, value] }) => {
      stubDevice(deviceDark);
      saveMode(from.mode);
      saveDensity(from.density);
      const { server } = await openSettings();
      expect(screen.getByRole("button", { name: press }).getAttribute("aria-pressed")).toBe(
        "false",
      );

      await userEvent.click(screen.getByRole("button", { name: press }));

      expect({ mode: picked("Mode"), density: picked("Density") }).toEqual({
        mode: [shown.mode],
        density: [shown.density],
      });
      expect({ dark: html.classList.contains("dark"), density: html.dataset.density }).toEqual(
        page,
      );
      expect(values.get(key)).toBe(value);
      // The screen reads the settings and the last backup as it opens. The look isn't sent.
      expect(server.requests.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
        "GET /api/backups",
        "GET /api/settings",
      ]);
    },
  );

  it("has the choices picked that this device saved before", async () => {
    values.set("enzo-mode", "light");
    values.set("enzo-density", "comfortable");
    startLook();

    await openSettings();

    expect(picked("Mode")).toEqual(["Light"]);
    expect(picked("Density")).toEqual(["Comfortable"]);
  });
});

const COUNT = "Show how many times a task has carried over";

const box = () => screen.getByRole("checkbox", { name: COUNT });
const isChecked = () => box().getAttribute("aria-checked") === "true";

function daysCard(): HTMLElement {
  const card = screen.getByRole("heading", { level: 2, name: "Days and weeks" }).closest("section");
  if (!card) {
    throw new Error("no Days and weeks card on the page");
  }
  return card;
}

const alerts = () => within(daysCard()).queryAllByRole("alert");

/** An answer that the server holds back until the test releases it. */
function held() {
  let release: (answer: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolve) => {
    release = resolve;
  });
  return { answer: () => promise, release };
}

const never = () => new Promise<never>(() => {});

const refusal = (error: string) =>
  Response.json({ error, code: "internal" } satisfies ApiError, { status: 500 });

/** Opens Settings with the count on, and tells what was asked of the server about it. */
async function openCount(answers?: Answers) {
  const app = await openSettings({ answers });
  const asked = (method: string) =>
    app.server.requests.filter((request) => request.method === method);
  return {
    ...app,
    user: userEvent.setup(),
    reads: () => asked("GET").filter(({ path }) => path === SETTINGS).length,
    writes: () => asked("PUT").map(({ path, body }) => ({ path, body })),
  };
}

describe("days and weeks", () => {
  it.each<{ value: OnOff; checked: boolean }>([
    { value: "on", checked: true },
    { value: "off", checked: false },
  ])("shows the count as $value, as the server has it, over two facts", async (row) => {
    await openSettings({ value: row.value });

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(["Look", "Days and weeks", "Data"]);
    const card = daysCard();
    expect(card.closest('[data-slot="card-stack"]')).not.toBeNull();
    const rows = [...card.querySelectorAll('[data-slot="setting-row"]')];
    expect(
      rows.map((each) =>
        ["name", "caption"].map(
          (part) => each.querySelector(`[data-slot="setting-row-${part}"]`)?.textContent,
        ),
      ),
    ).toEqual([
      [COUNT, "A small plain number beside the task."],
      ["Week starts on", "Weekly snapshots run from this day."],
      ["A day stays open until", "After this time the day before is frozen."],
    ]);
    const controls = rows.map((each) => each.querySelector('[data-slot="setting-row-control"]'));
    expect(controls[0]?.contains(box())).toBe(true);
    expect(isChecked()).toBe(row.checked);
    expect(controls.slice(1).map((control) => control?.innerHTML)).toEqual([
      "Monday",
      "12:00 the next day",
    ]);
    expect(within(card).getAllByRole("checkbox")).toHaveLength(1);
    for (const role of ["button", "combobox", "textbox"]) {
      expect(within(card).queryAllByRole(role)).toEqual([]);
    }
    expect(alerts()).toEqual([]);
  });

  it("shows each press before the server answers, and saves them in order", async () => {
    const { server, user, reads, writes } = await openCount();
    const first = held();
    const second = held();
    const answers = [first, second];
    let asked = 0;
    server.answers[PUT_COUNT] = () => answers[asked++]?.answer();
    const path = "/api/settings/show-carry-over-count";

    await user.click(box());
    await waitFor(() => expect(isChecked()).toBe(false));
    await user.click(box());
    await waitFor(() => expect(isChecked()).toBe(true));
    expect(writes()).toEqual([{ path, body: { value: "off" } }]);

    server.answers[SETTINGS] = settings("off");
    first.release(count("off"));
    await waitFor(() => expect(writes()).toHaveLength(2));
    expect(writes()[1]).toEqual({ path, body: { value: "on" } });
    expect(isChecked()).toBe(true);
    expect(reads()).toBe(1);

    server.answers[SETTINGS] = settings("on");
    second.release(count("on"));
    await waitFor(() => expect(reads()).toBe(2));
    expect(isChecked()).toBe(true);
    expect(alerts()).toEqual([]);
  });

  it("goes back and says why when the server refuses, until the next press", async () => {
    const { server, user } = await openCount();
    const refused = held();
    server.answers[PUT_COUNT] = refused.answer;

    await user.click(box());
    await waitFor(() => expect(isChecked()).toBe(false));
    // With no new answer about the settings, only the screen itself can put it back.
    server.answers[SETTINGS] = never;
    refused.release(refusal("The disk is full."));

    const alert = await within(daysCard()).findByRole("alert");
    expect(alert.textContent).toBe("The setting couldn't be saved. The disk is full.");
    await waitFor(() => expect(isChecked()).toBe(true));
    const heading = within(daysCard()).getByRole("heading");
    const row = daysCard().querySelector('[data-slot="setting-row"]');
    expect(heading.compareDocumentPosition(alert)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(row && alert.compareDocumentPosition(row)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);

    server.answers[PUT_COUNT] = never;
    await user.click(box());
    await waitFor(() => expect(alerts()).toEqual([]));
    await waitFor(() => expect(isChecked()).toBe(false));
  });

  it.each([
    { presses: ["refused", "refused"], whileWaiting: true, atTheEnd: true },
    { presses: ["refused", "refused", "refused"], whileWaiting: false, atTheEnd: true },
    { presses: ["saved", "refused"], whileWaiting: true, atTheEnd: false },
  ])("ends on what is saved after presses that are $presses", async (row) => {
    const { server, user, reads, writes } = await openCount();
    const answers = row.presses.map(held);
    let asked = 0;
    server.answers[PUT_COUNT] = () => answers[asked++]?.answer();
    for (const index of answers.keys()) {
      await user.click(box());
      await waitFor(() => expect(isChecked()).toBe(index % 2 === 1));
    }
    // With no new answer about the settings, only the screen itself can put it back.
    server.answers[SETTINGS] = never;

    const lines: string[] = [];
    for (const [index, answer] of answers.entries()) {
      if (row.presses[index] === "saved") {
        answer.release(count(index % 2 === 1 ? "on" : "off"));
      } else {
        answer.release(refusal(`Refusal ${index + 1}.`));
        lines.push(`The setting couldn't be saved. Refusal ${index + 1}.`);
      }
      await waitFor(() => expect(alerts().map((alert) => alert.textContent)).toEqual(lines));
      if (index < answers.length - 1) {
        await waitFor(() => expect(writes()).toHaveLength(index + 2));
        expect(isChecked()).toBe(row.whileWaiting);
        expect(reads()).toBe(1);
      }
    }
    await waitFor(() => expect(reads()).toBe(2));
    await waitFor(() => expect(isChecked()).toBe(row.atTheEnd));
  });

  it.each<{ what: string; saved: OnOff; checked: boolean }>([
    { what: "was saved", saved: "off", checked: false },
    { what: "wasn't saved", saved: "on", checked: true },
  ])("shows what the server has after a press with no answer that $what", async (row) => {
    const noAnswer = new TypeError("Failed to fetch");
    const { server, user } = await openCount({
      "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
      [PUT_COUNT]: noAnswer,
    });
    server.answers[SETTINGS] = noAnswer;

    await user.click(box());
    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    server.answers[SETTINGS] = settings(row.saved);
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await screen.findByRole("heading", { level: 1, name: "Settings" });
    expect(isChecked()).toBe(row.checked);
    expect(alerts().map((alert) => alert.textContent)).toEqual([
      "The server didn't answer when you changed the setting. The box shows whether it was saved.",
    ]);
  });

  it("leaves the count out of Today before the server has answered", async () => {
    const dentist: TaskWithHistory = {
      id: 1,
      title: "Call the dentist",
      day: "2027-03-10",
      deliverableId: null,
      doneOn: null,
      position: 0,
      carryOverCount: 1,
      movedFrom: null,
    };
    const { user } = await openCount({
      "/api/tasks": ({ search }: StubRequest) => (search === "?unplanned=true" ? [] : [dentist]),
      "/api/deliverables": [],
      [PUT_COUNT]: never,
    });

    await user.click(box());
    await user.click(screen.getAllByRole("link", { name: "Today" })[0] as HTMLElement);

    await screen.findByRole("heading", { level: 1, name: "Today" });
    expect(screen.getByRole("checkbox", { name: dentist.title })).toBeDefined();
    expect(screen.queryByText(/Carried over/)).toBeNull();
  });
});

describe("the export", () => {
  const SAVED_URL = "blob:enzo-export";
  const MOMENT = "2027-03-09T09:00:00.000Z";

  /** Made-up data with a row in every list. */
  const everything = (exportedAt: string): Export => ({
    exportedAt,
    goals: [
      {
        id: 1,
        title: "Run a half marathon",
        why: "To see if I can train for months.",
        targetDate: "2027-06-28",
        droppedAt: null,
        achievedOn: null,
      },
    ],
    goalDateChanges: [
      { id: 1, goalId: 1, oldDate: "2027-06-21", newDate: "2027-06-28", changedAt: MOMENT },
    ],
    deliverables: [
      {
        id: 2,
        goalId: 1,
        title: "Run a 15 km race",
        startDate: "2027-03-01",
        dueDate: "2027-04-30",
        finishedOn: null,
        notes: "Høst, by the river",
      },
    ],
    deliverableDateChanges: [
      { id: 1, deliverableId: 2, oldDate: "2027-04-23", newDate: "2027-04-30", changedAt: MOMENT },
    ],
    tasks: [
      {
        id: 3,
        title: "Run 6 miles",
        day: "2027-03-10",
        deliverableId: 2,
        doneOn: null,
        position: 0,
      },
    ],
    taskMoves: [
      {
        id: 1,
        taskId: 3,
        fromDay: "2027-03-09",
        toDay: "2027-03-10",
        reason: "carry_over",
        movedAt: MOMENT,
      },
    ],
    workSessions: [{ id: 1, startedAt: MOMENT, endedAt: "2027-03-09T12:30:00.000Z" }],
    hoursTargets: [{ id: 1, hoursPerWeek: 37.5, appliesFrom: "2027-03-08" }],
    stressRatings: [{ id: 1, level: 4, ratedAt: MOMENT, note: "Three calls in a row" }],
    snapshots: [
      {
        id: 1,
        kind: "weekly",
        periodStart: "2027-03-01",
        frozenAt: MOMENT,
        content: { goals: [{ id: 1, title: "Run a half marathon" }], note: null },
      },
    ],
    workSnapshots: [],
    conversations: [{ id: 1, startedAt: MOMENT }],
    conversationMessages: [
      {
        id: 1,
        conversationId: 1,
        turn: 1,
        from: "john",
        text: "What is left?",
        source: null,
        state: null,
      },
    ],
    tokenUses: [{ id: 1, calledAt: MOMENT, model: "Made up", tokensIn: 1200, tokensOut: 34 }],
    settings: [{ name: "show-carry-over-count", value: "off" }],
    appMeta: [{ key: "carried-over-through", value: "2027-03-09" }],
  });

  const createObjectURL = vi.fn((_file: Blob) => SAVED_URL);
  const revokeObjectURL = vi.fn((_url: string) => {});
  let saved: { name: string; url: string }[];

  // jsdom has neither of the two. The rest of `URL` is used by the router and the stubbed server.
  beforeEach(() => {
    createObjectURL.mockClear();
    revokeObjectURL.mockClear();
    Object.assign(URL, { createObjectURL, revokeObjectURL });
    saved = [];
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(function (
      this: HTMLAnchorElement,
    ) {
      saved.push({ name: this.download, url: this.href });
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
    Reflect.deleteProperty(URL, "createObjectURL");
    Reflect.deleteProperty(URL, "revokeObjectURL");
  });

  const exportButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Export data" });

  it("asks once and saves all that was answered, named for the local day of the export", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // Half past midnight in Auckland is still the day before in UTC. The app's own day is 10 March.
    vi.stubEnv("TZ", "Pacific/Auckland");
    const exportedAt = new Date(2027, 2, 12, 0, 30).toISOString();
    expect(exportedAt).toMatch(/^2027-03-11/);
    // A page left open over an update of Enzo doesn't know the newest fields, and they are John's too.
    const known = everything(exportedAt);
    const answer = {
      ...known,
      goals: known.goals.map((goal) => ({ ...goal, madeUpField: "blue" })),
      madeUpList: [{ id: 1, title: "Stretch" }],
    };
    let giveAnswer = (_answer: Export) => {};
    const waiting = new Promise<Export>((resolve) => {
      giveAnswer = resolve;
    });
    const { server } = await openSettings({ answers: { "/api/export": () => waiting } });
    expect(exportButton().disabled).toBe(false);

    await userEvent.click(exportButton());
    await waitFor(() => expect(exportButton().disabled).toBe(true));
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(saved).toEqual([]);

    giveAnswer(answer);
    await waitFor(() => expect(exportButton().disabled).toBe(false));

    // The screen reads the settings and the last backup as it opens.
    expect(server.requests.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
      "GET /api/backups",
      "GET /api/export",
      "GET /api/settings",
    ]);
    expect(saved).toEqual([{ name: "enzo-export-2027-03-12.json", url: SAVED_URL }]);
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    const file = createObjectURL.mock.calls[0]?.[0];
    expect(file?.type).toBe("application/json");
    expect(JSON.parse((await file?.text()) ?? "")).toEqual(answer);
    expect(screen.queryByRole("alert")).toBeNull();

    // The browser may still be reading the file for a while.
    vi.advanceTimersByTime(30_000);
    expect(revokeObjectURL).not.toHaveBeenCalled();
    vi.advanceTimersByTime(10_000);
    expect(revokeObjectURL.mock.calls).toEqual([[SAVED_URL]]);
  });

  it.each([
    {
      name: "the server refuses",
      answer: Response.json(
        { error: "Something went wrong on the server.", code: "internal" },
        { status: 500 },
      ),
      says: "The export couldn't be made. Something went wrong on the server.",
    },
    {
      name: "no answer comes",
      answer: new TypeError("Failed to fetch"),
      unreachable: true,
      says: "The server didn't answer, so nothing was downloaded.",
    },
    {
      name: "the answer has the wrong shape",
      answer: { exportedAt: MOMENT },
      says: "The export couldn't be made.",
    },
  ])("saves nothing and says why until the next press when $name", async (row) => {
    const { server } = await openSettings({
      answers: {
        "/api/export": row.answer,
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
      },
    });

    await userEvent.click(exportButton());
    if (row.unreachable) {
      await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    const [heading, body, setting] = [...(cardOf("Data")?.children ?? [])];
    expect(heading?.textContent).toBe("Data");
    expect(body?.contains(alert)).toBe(true);
    expect(body?.getAttribute("data-slot")).toBe("card-body");
    expect(setting?.contains(exportButton())).toBe(true);
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(saved).toEqual([]);

    server.answers["/api/export"] = () => new Promise(() => {});
    await userEvent.click(exportButton());
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
    expect(exportButton().disabled).toBe(true);
  });
});

describe("the data", () => {
  it.each([
    {
      when: "this year",
      lastBackupAt: madeAt(2027, 0, 14),
      now: new Date(2027, 2, 10, 9, 0),
      value: "Last backup Thu 14 Jan, 02:00",
      time: "Last backup Thu 14 Jan, 02:00",
    },
    {
      when: "last year",
      lastBackupAt: madeAt(2027, 11, 31),
      now: new Date(2028, 0, 1, 9, 0),
      value: "Last backup Fri 31 Dec 2027, 02:00",
      time: "Last backup Fri 31 Dec 2027, 02:00",
    },
    {
      when: "never",
      lastBackupAt: null,
      now: new Date(2027, 2, 10, 9, 0),
      value: "– No backup made yet",
      time: undefined,
    },
  ])(
    "shows the export, the last backup, made $when, and the connection in the last card",
    async ({ lastBackupAt, now, value, time }) => {
      await openSettings({ lastBackupAt, now });

      const card = cardOf("Data");
      const cards = card
        ?.closest('[data-slot="card-stack"]')
        ?.querySelectorAll('[data-slot="card"]');
      expect([...(cards ?? [])].at(-1)).toBe(card);

      const rows = rowsOf(card);
      expect(
        rows.map((row) => ({
          name: textOf(row, "setting-row-name"),
          caption: textOf(row, "setting-row-caption"),
          value: textOf(row, "setting-row-control"),
        })),
      ).toEqual([
        {
          name: "Export",
          caption: "Everything in Enzo as one JSON file.",
          value: "Export data",
        },
        {
          name: "Backups",
          caption: "Saved on the Mac Studio each night. The last 30 are kept.",
          value,
        },
        {
          name: "Connection",
          caption: "This device reaches Enzo on the Mac Studio.",
          value: "Connected",
        },
      ]);
      const exportButton = within(rows[0] as HTMLElement).getByRole("button", {
        name: "Export data",
      });
      expect(exportButton.querySelector("svg.lucide-download")).not.toBeNull();
      // Only a time is small and muted. The sentence is plain text.
      expect(textOf(rows[1], "setting-time")).toBe(time);
    },
  );

  const noAnswer = new TypeError("Failed to fetch");

  const visiblyConnected = () =>
    screen.queryAllByText("Connected").filter((word) => !word.closest("[hidden]"));

  it("shows the unreachable screen when it opens and gets no answer", async () => {
    const goal = {
      id: 12,
      title: "Run a half marathon",
      why: null,
      targetDate: "2027-03-28",
      droppedAt: null,
      achievedOn: null,
      status: "active",
      progress: { finished: 0, total: 0 },
      pace: null,
      deliverables: [],
      dateChanges: [],
    };
    renderApp({
      path: "/goals/12",
      answers: { "/api/goals/12": goal, "/api/backups": noAnswer, [SETTINGS]: [] },
    });
    await screen.findByRole("heading", { level: 1, name: goal.title });

    const rail = document.querySelector<HTMLElement>('[data-slot="page-layout-rail"]');
    await userEvent.click(within(rail as HTMLElement).getByRole("link", { name: "Settings" }));

    await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
    expect(visiblyConnected()).toEqual([]);
  });

  it("shows the unreachable screen when it reads again and gets no answer", async () => {
    const { server, queryClient } = await openSettings();
    expect(visiblyConnected()).toHaveLength(1);

    server.answers["/api/backups"] = noAnswer;
    await act(() => queryClient.invalidateQueries());

    await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
    expect(visiblyConnected()).toEqual([]);
  });
});
