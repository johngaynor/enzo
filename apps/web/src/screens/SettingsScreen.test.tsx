import type {
  ApiError,
  ChatCost,
  Export,
  HoursTarget,
  OnOff,
  SetHoursTarget,
  SetSetting,
  Setting,
  TaskWithHistory,
  WorkWeek,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { snapshotQueries } from "../api/snapshots.ts";
import { stressRatingQueries } from "../api/stressRatings.ts";
import { type Density, type Mode, saveDensity, saveMode, startLook } from "../look.ts";
import { chatStatuses, GEMMA, gemmaStatus, KEY_FILE, MODELS } from "../test/chatStatus.ts";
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

const CHAT_STATUS = "/api/chat/status";
const WEEK = "/api/work-sessions/week/2027-03-08";
const TARGETS = "/api/hours-target";
const PUT_TARGET = `PUT ${TARGETS}`;
const COST = "/api/chat/cost";
const CONTRIBUTORS = "/api/stress-contributors";

/** What the server answers about the chat's cost this month. */
const cost = (dollars: number, unpricedModels: string[] = []): ChatCost => ({
  dollars,
  unpricedModels,
});

/** What the server answers about a week of March 2027 with no work, by the date of its Monday. */
function weekWith(hoursTarget: number | null, monday = 8): WorkWeek {
  const day = (date: number) => `2027-03-${String(date).padStart(2, "0")}`;
  return {
    firstDay: day(monday),
    lastDay: day(monday + 6),
    days: Array.from({ length: 7 }, (_, index) => ({ day: day(monday + index), workedMs: 0 })),
    workedMs: 0,
    hoursTarget,
  };
}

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
  now?: Date | (() => Date);
  value?: OnOff;
  /**
   * What the server answers besides the last backup, the setting, no key, the week, no targets,
   * no cost and no stress contributors, or in place of them.
   */
  answers?: Answers;
} = {}) {
  const app = renderApp({
    path: "/settings",
    now,
    answers: {
      "/api/backups": { lastBackupAt },
      [SETTINGS]: settings(value),
      [CHAT_STATUS]: chatStatuses.missing,
      [WEEK]: weekWith(null),
      [TARGETS]: [],
      [COST]: cost(0),
      [CONTRIBUTORS]: [],
      ...answers,
    },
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
  vi.useRealTimers();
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
      // The screen reads the settings, the last backup, the chat's status and cost, the targets,
      // the contributors and the week as it opens. The look isn't sent.
      expect(server.requests.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
        "GET /api/backups",
        `GET ${COST}`,
        `GET ${CHAT_STATUS}`,
        `GET ${TARGETS}`,
        "GET /api/settings",
        `GET ${CONTRIBUTORS}`,
        `GET ${WEEK}`,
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
    await screen.findByRole("heading", { level: 2, name: "Work" });
    await screen.findByRole("heading", { level: 2, name: "AI" });

    expect(
      screen.getAllByRole("heading", { level: 2 }).map((heading) => heading.textContent),
    ).toEqual(["Work", "Mentals", "Look", "Days and weeks", "AI", "Data"]);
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

describe("the AI", () => {
  const PATH = "/api/settings/use-ai";
  const aiBox = () => screen.getByRole("checkbox", { name: "Use the AI" });
  const isOn = () => aiBox().getAttribute("aria-checked") === "true";

  it.each<{ when: string; saved: Setting[]; checked: boolean }>([
    { when: "on when the server doesn't name it", saved: [], checked: true },
    { when: "off when it is saved so", saved: [{ name: "use-ai", value: "off" }], checked: false },
  ])("has one on/off row, first, $when", async ({ saved, checked }) => {
    await openSettings({ answers: { [SETTINGS]: saved } });

    const [row] = rowsOf(cardOf("AI"));
    expect([textOf(row, "setting-row-name"), textOf(row, "setting-row-caption")]).toEqual([
      "Use the AI",
      "When it is off, nothing is sent to a model and the Chat screen can't be used.",
    ]);
    expect(row?.contains(aiBox())).toBe(true);
    expect(within(cardOf("AI") as HTMLElement).getAllByRole("checkbox")).toHaveLength(1);
    expect(isOn()).toBe(checked);
  });

  it("is turned off by a press, and says in its own card why when the server refuses", async () => {
    const { server, user, writes } = await openCount();
    const off: Setting = { name: "use-ai", value: "off" };
    server.answers[`PUT ${PATH}`] = off;
    server.answers[SETTINGS] = [count("on"), off];

    await user.click(aiBox());
    await waitFor(() => expect(isOn()).toBe(false));
    expect(writes()).toEqual([{ path: PATH, body: { value: "off" } }]);
    expect(isChecked()).toBe(true);

    server.answers[`PUT ${PATH}`] = refusal("The disk is full.");
    await user.click(aiBox());
    const alert = await within(cardOf("AI") as HTMLElement).findByRole("alert");
    expect(alert.textContent).toBe("The setting couldn't be saved. The disk is full.");
    expect(alerts()).toEqual([]);
    await waitFor(() => expect(isOn()).toBe(false));
  });
});

describe("the weekly target", () => {
  const TARGET = "Weekly hours target";
  const HISTORY = "Target history";
  const WRONG = "Enter a number of hours above 0, up to 168, or leave it empty.";

  const PUT_WORK = "PUT /api/settings/show-work";

  const workBox = () => screen.getByRole("checkbox", { name: "Work area" });
  const workIsOn = () => workBox().getAttribute("aria-checked") === "true";
  const workRows = () => rowsOf(cardOf("Work")).map((row) => textOf(row, "setting-row-name"));

  const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: TARGET });
  const workAlerts = () =>
    within(cardOf("Work") as HTMLElement)
      .queryAllByRole("alert")
      .map((alert) => alert.textContent);

  /** What a screen reader hears after the field's name and value. */
  const description = () =>
    (field().getAttribute("aria-describedby") ?? "")
      .split(" ")
      .map((id) => document.getElementById(id)?.textContent);

  const savedAs = (hoursPerWeek: number | null): HoursTarget => ({
    id: 1,
    hoursPerWeek,
    appliesFrom: "2027-03-08",
  });

  async function openTarget(hoursTarget: number | null, answers?: Answers, now?: () => Date) {
    const app = await openSettings({
      now,
      answers: { [WEEK]: weekWith(hoursTarget), ...answers },
    });
    await screen.findByRole("textbox", { name: TARGET });
    return {
      ...app,
      user: userEvent.setup(),
      /** What was sent to be saved, in order. */
      sent: () =>
        app.server.requests
          .filter(({ method, path }) => `${method} ${path}` === PUT_TARGET)
          .map(({ body }) => (body as SetHoursTarget).hoursPerWeek),
    };
  }

  type User = ReturnType<typeof userEvent.setup>;

  /** Puts a text in the field in place of what it has. */
  async function type(user: User, text: string) {
    await user.clear(field());
    if (text !== "") {
      await user.type(field(), text);
    }
  }

  it.each([
    { target: 40, value: "40" },
    { target: 37.5, value: "37.5" },
    { target: null, value: "" },
  ])("shows a target of $target in the first card", async ({ target, value }) => {
    await openTarget(target);
    await screen.findByText(HISTORY);

    const rows = rowsOf(cardOf("Work"));
    expect(
      rows.map((row) => [textOf(row, "setting-row-name"), textOf(row, "setting-row-caption")]),
    ).toEqual([
      ["Work area", "Shows Work in the navigation and the clock on Today."],
      [TARGET, "Shown beside the hours worked each week. Leave it empty for no target."],
      [HISTORY, "A past week keeps the target it had then."],
    ]);
    expect(rows[0]?.contains(workBox())).toBe(true);
    expect(workIsOn()).toBe(true);
    expect(rows[1]?.contains(field())).toBe(true);
    expect(field().value).toBe(value);
    expect(description()).toEqual(["hours a week"]);
    expect(workAlerts()).toEqual([]);
  });

  it.each<{ by: string; typed: string; sends: number | null; shows: string; readAgain: boolean }>([
    { by: "{Enter}", typed: "30", sends: 30, shows: "30", readAgain: true },
    { by: "{Tab}", typed: " 37.50 ", sends: 37.5, shows: "37.5", readAgain: true },
    { by: "{Enter}", typed: "", sends: null, shows: "", readAgain: true },
    { by: "{Tab}", typed: "", sends: null, shows: "", readAgain: true },
    { by: "{Enter}", typed: "168", sends: 168, shows: "168", readAgain: false },
  ])(
    "saves '$typed' once by $by, and read again after: $readAgain",
    async ({ by, typed, sends, shows, readAgain }) => {
      const { server, user, sent } = await openTarget(40);
      const answer = held();
      server.answers[PUT_TARGET] = answer.answer;

      await type(user, typed);
      expect(sent()).toEqual([]);
      await user.keyboard(by);
      await waitFor(() => expect(sent()).toEqual([sends]));
      // Leaves the field, if it hasn't already, while the answer is on its way.
      await user.click(document.body);
      expect(field().value).toBe(typed);

      server.answers[WEEK] = readAgain ? weekWith(sends) : 500;
      answer.release(savedAs(sends));
      const reads = () => server.requests.filter(({ path }) => path === WEEK).length;
      await waitFor(() => expect(reads()).toBe(2));
      await waitFor(() => expect(field().value).toBe(shows));
      await user.click(field());
      await user.tab();

      expect(field().value).toBe(shows);
      expect(sent()).toEqual([sends]);
      expect(workAlerts()).toEqual([]);
    },
  );

  it("keeps what is typed while a save is on its way, and saves it after that one", async () => {
    const { server, user, sent } = await openTarget(40);
    const answers = [held(), held()];
    let asked = 0;
    server.answers[PUT_TARGET] = () => answers[asked++]?.answer();

    await type(user, "30");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(sent()).toEqual([30]));
    // The target that is still the saved one, which the first save is about to change.
    await type(user, "40");
    await user.keyboard("{Enter}");
    expect(sent()).toEqual([30]);

    server.answers[WEEK] = weekWith(30);
    answers[0]?.release(savedAs(30));
    await waitFor(() => expect(sent()).toEqual([30, 40]));
    expect(field().value).toBe("40");

    server.answers[WEEK] = weekWith(40);
    answers[1]?.release(savedAs(40));
    const reads = () => server.requests.filter(({ path }) => path === WEEK).length;
    await waitFor(() => expect(reads()).toBe(3));
    await user.tab();
    expect(field().value).toBe("40");
    expect(sent()).toEqual([30, 40]);
  });

  it.each(["40", " 40.0 "])("sends nothing for '%s' when the target is 40", async (typed) => {
    const { user, sent } = await openTarget(40);

    await type(user, typed);
    await user.keyboard("{Enter}");
    await waitFor(() => expect(field().value).toBe("40"));
    await type(user, typed);
    await user.tab();
    await waitFor(() => expect(field().value).toBe("40"));

    expect(sent()).toEqual([]);
  });

  it.each(["abc", "0", "-1", "168.5", "37,5"])(
    "doesn't send '%s', and says what to enter",
    async (typed) => {
      const { user, sent } = await openTarget(40);

      await type(user, typed);
      expect(description()).toEqual(["hours a week"]);
      await user.keyboard("{Enter}");
      await waitFor(() => expect(description()).toEqual(["hours a week", WRONG]));
      await user.tab();

      expect(description()).toEqual(["hours a week", WRONG]);
      expect(field().value).toBe(typed);
      expect(sent()).toEqual([]);

      await user.type(field(), "1");
      expect(description()).toEqual(["hours a week"]);
    },
  );

  it.each([
    {
      how: "the server refuses",
      answer: refusal("The disk is full."),
      unreachable: false,
      says: "The target couldn't be saved. The disk is full.",
    },
    {
      how: "no answer comes",
      answer: new TypeError("Failed to fetch"),
      unreachable: true,
      says: "The server didn't answer when you changed the target. Work shows whether it was saved.",
    },
  ])("says why and keeps what was typed when $how", async ({ answer, unreachable, says }) => {
    const { server, user, sent } = await openTarget(40, {
      "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
      [PUT_TARGET]: answer,
    });

    await type(user, "30");
    await user.keyboard("{Enter}");
    if (unreachable) {
      await user.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });
    }

    await waitFor(() => expect(workAlerts()).toEqual([says]));
    const [heading, body, areaRow, row] = [...(cardOf("Work")?.children ?? [])];
    expect(heading?.textContent).toBe("Work");
    expect(body?.getAttribute("data-slot")).toBe("card-body");
    expect(body?.textContent).toBe(says);
    expect(areaRow?.contains(workBox())).toBe(true);
    expect(row?.contains(field())).toBe(true);

    await user.click(field());
    await user.tab();
    expect(field().value).toBe("30");
    expect(workAlerts()).toEqual([says]);
    expect(sent()).toEqual([30]);

    server.answers[PUT_TARGET] = never;
    await user.click(field());
    await user.keyboard("{Enter}");
    await waitFor(() => expect(sent()).toEqual([30, 30]));
    await waitFor(() => expect(workAlerts()).toEqual([]));
    expect(field().value).toBe("30");
  });

  it.each([
    { when: "after the save has failed", early: false },
    { when: "while the save is on its way", early: true },
  ])("sends a value again on leaving when it was typed again $when", async ({ early }) => {
    const answer = held();
    const { user, sent } = await openTarget(40, { [PUT_TARGET]: answer.answer });
    await type(user, "30");
    await user.tab();
    await waitFor(() => expect(sent()).toEqual([30]));

    if (early) {
      await type(user, "30");
    }
    answer.release(refusal("The disk is full."));
    await waitFor(() => expect(workAlerts()).toHaveLength(1));
    if (!early) {
      await type(user, "30");
    }
    expect(sent()).toEqual([30]);

    await user.tab();
    await waitFor(() => expect(sent()).toEqual([30, 30]));
  });

  it.each([
    { what: "30", before: [] },
    { what: "30 twice", before: ["30"] },
    { what: "30, a wrong value and 30", before: ["30", "abc"] },
  ])("stays once when the save of $what fails after two presses on a link", async ({ before }) => {
    const answer = held();
    const { router, user, sent } = await openTarget(40, {
      [PUT_TARGET]: answer.answer,
      "/api/goals": [],
    });
    const press = () =>
      user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    for (const typed of before) {
      await type(user, typed);
      await user.tab();
    }
    await type(user, "30");
    await press();
    await press();
    await waitFor(() => expect(sent()).toEqual([30]));
    expect(router.state.location.pathname).toBe("/settings");

    answer.release(refusal("The disk is full."));
    await waitFor(() =>
      expect(workAlerts()).toEqual(["The target couldn't be saved. The disk is full."]),
    );
    await act(async () => {});
    expect(router.state.location.pathname).toBe("/settings");
    expect(field().value).toBe("30");

    await press();
    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual([30]);
  });

  it("stays when another value is typed while another screen waits for the save", async () => {
    const answer = held();
    const { server, router, user, sent } = await openTarget(40, {
      [PUT_TARGET]: answer.answer,
      "/api/goals": [],
    });
    await type(user, "30");
    void router.navigate({ to: "/goals" });
    await waitFor(() => expect(sent()).toEqual([30]));
    await type(user, "35");

    server.answers[WEEK] = weekWith(30);
    answer.release(savedAs(30));
    const reads = () => server.requests.filter(({ path }) => path === WEEK).length;
    await waitFor(() => expect(reads()).toBe(2));
    await act(async () => {});
    expect(router.state.location.pathname).toBe("/settings");
    expect(field().value).toBe("35");

    server.answers[PUT_TARGET] = savedAs(35);
    void router.navigate({ to: "/goals" });
    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual([30, 35]);
  });

  it("goes to another screen once what was typed is saved", async () => {
    const answer = held();
    const { server, router, user, sent } = await openTarget(40, {
      [PUT_TARGET]: answer.answer,
      "/api/goals": [],
    });
    await type(user, "30");

    // As with the browser's own way back, which doesn't leave the field first.
    void router.navigate({ to: "/goals" });
    await waitFor(() => expect(sent()).toEqual([30]));
    expect(field().value).toBe("30");

    server.answers[WEEK] = weekWith(30);
    answer.release(savedAs(30));
    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual([30]);
  });

  it.each([
    { typed: "30", way: "a link", sends: [30] },
    { typed: "30", way: "the browser", sends: [30] },
    { typed: "200", way: "a link", sends: [] },
    { typed: "200", way: "the browser", sends: [] },
  ])("stays once to say why '$typed' isn't saved, when left by $way", async (row) => {
    const { router, user, sent } = await openTarget(40, {
      [PUT_TARGET]: refusal("The disk is full."),
      "/api/goals": [],
    });
    const go = async () => {
      if (row.way === "a link") {
        await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
      } else {
        void router.navigate({ to: "/goals" });
      }
    };
    await type(user, row.typed);

    await go();
    await waitFor(() =>
      expect([...workAlerts(), ...description()]).toEqual(
        row.sends.length > 0
          ? ["The target couldn't be saved. The disk is full.", "hours a week"]
          : ["hours a week", WRONG],
      ),
    );
    await act(async () => {});
    expect(router.state.location.pathname).toBe("/settings");
    expect(field().value).toBe(row.typed);

    await go();
    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual(row.sends);
  });

  const health = { ok: true, today: "2027-03-10", todayIsOpen: true };

  /** Has the unreachable screen hide Settings, until John tries again. */
  async function loseAndFindServer({
    server,
    queryClient,
    user,
  }: Awaited<ReturnType<typeof openTarget>>) {
    server.answers["/api/backups"] = new TypeError("Failed to fetch");
    await act(() => queryClient.invalidateQueries());
    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    server.answers["/api/backups"] = { lastBackupAt: null };
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { level: 1, name: "Settings" });
  }

  it("doesn't send what is half typed when the unreachable screen hides it", async () => {
    const app = await openTarget(40, { "/api/health": health, [PUT_TARGET]: savedAs(3) });
    await type(app.user, "3");

    await loseAndFindServer(app);

    expect(field().value).toBe("3");
    expect(app.sent()).toEqual([]);
  });

  it("sends what the unreachable screen hid once the Work area is turned off", async () => {
    const app = await openTarget(40, {
      "/api/health": health,
      [PUT_TARGET]: savedAs(30),
      [PUT_WORK]: never,
    });
    await type(app.user, "30");
    await loseAndFindServer(app);
    expect(app.sent()).toEqual([]);

    await app.user.click(workBox());

    await waitFor(() => expect(workRows()).toEqual(["Work area"]));
    await waitFor(() => expect(app.sent()).toEqual([30]));
  });

  it("sends what was typed on leaving when the other device has turned Work off", async () => {
    const { server, queryClient, router, user, sent } = await openTarget(40, {
      [PUT_TARGET]: savedAs(30),
      "/api/goals": [],
    });
    await type(user, "30");
    server.answers[SETTINGS] = [{ name: "show-work", value: "off" }];
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(workRows()).toEqual(["Work area"]));

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);

    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual([30]);
  });

  it("shows a target that is saved just after a new week has begun", async () => {
    let now = new Date(2027, 2, 14, 23, 59, 50);
    const { user, sent } = await openTarget(
      40,
      {
        [PUT_TARGET]: { ...savedAs(35), appliesFrom: "2027-03-15" },
        "/api/work-sessions/week/2027-03-15": weekWith(35, 15),
      },
      () => now,
    );
    now = new Date(2027, 2, 15, 0, 0, 10);

    await type(user, "35");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(sent()).toEqual([35]));
    await user.tab();
    await act(async () => {});
    // What is typed next isn't a draft left from before.
    await waitFor(() => expect(field().value).toBe("35"));
    await user.click(field());
    await user.tab();

    expect(field().value).toBe("35");
    expect(sent()).toEqual([35]);
  });

  /** What the row of the target's history says, if it is there. */
  const historyText = () =>
    textOf(
      rowsOf(cardOf("Work")).find((row) => textOf(row, "setting-row-name") === HISTORY),
      "setting-row-control",
    );

  it("says what the target was before, once the targets are there", async () => {
    const answer = held();
    await openTarget(40, { [TARGETS]: answer.answer });
    expect(field().value).toBe("40");
    expect(historyText()).toBeUndefined();

    answer.release([
      { id: 1, hoursPerWeek: 36, appliesFrom: "2027-02-15" },
      { id: 2, hoursPerWeek: 45, appliesFrom: "2027-02-22" },
      { id: 3, hoursPerWeek: 40, appliesFrom: "2027-03-08" },
    ]);
    await waitFor(() => expect(historyText()).toBe("40h from Mon 8 Mar · 45h before"));
  });

  it.each([
    { what: "are read again", readAgain: true },
    { what: "can't be read again", readAgain: false },
  ])("changes the history after a save when the targets $what", async ({ readAgain }) => {
    const before = { id: 1, hoursPerWeek: 36, appliesFrom: "2027-03-01" };
    const saved = { id: 2, hoursPerWeek: 30, appliesFrom: "2027-03-08" };
    const { server, user } = await openTarget(36, { [TARGETS]: [before], [PUT_TARGET]: saved });
    await waitFor(() => expect(historyText()).toBe("36h from Mon 1 Mar"));

    server.answers[TARGETS] = readAgain ? [before, saved] : 500;
    await type(user, "30");
    await user.keyboard("{Enter}");

    const reads = () =>
      server.requests.filter(({ method, path }) => method === "GET" && path === TARGETS).length;
    await waitFor(() => expect(reads()).toBe(2));
    await waitFor(() => expect(historyText()).toBe("30h from Mon 8 Mar · 36h before"));
  });

  it("has only the switch in its card until the week is there", async () => {
    const answer = held();
    await openSettings({ answers: { [WEEK]: answer.answer } });
    expect(workRows()).toEqual(["Work area"]);

    answer.release(weekWith(40));
    await waitFor(() => expect(workRows()).toEqual(["Work area", TARGET, HISTORY]));
  });

  it("is hidden with its history while the Work area is off, and is back once it is on", async () => {
    const off: Setting = { name: "show-work", value: "off" };
    const on: Setting = { name: "show-work", value: "on" };
    const target = { id: 1, hoursPerWeek: 40, appliesFrom: "2027-03-08" };
    const { server } = await openSettings({
      answers: {
        [SETTINGS]: [off],
        [WEEK]: weekWith(40),
        [TARGETS]: [target],
        [PUT_WORK]: () => {
          server.answers[SETTINGS] = [on];
          return on;
        },
      },
    });
    await act(async () => {});
    expect(workRows()).toEqual(["Work area"]);
    expect(workIsOn()).toBe(false);

    await userEvent.click(workBox());

    await waitFor(() => expect(workRows()).toEqual(["Work area", TARGET, HISTORY]));
    expect(workIsOn()).toBe(true);
    expect(field().value).toBe("40");
    expect(historyText()).toBe("40h from Mon 8 Mar");
    const writes = server.requests.filter(({ method }) => method !== "GET");
    expect(writes.map(({ body }) => body)).toEqual([{ value: "on" }]);
  });

  it("doesn't hold John on Settings for what was typed once the Work area is off", async () => {
    const { user, router, sent } = await openTarget(40, { [PUT_WORK]: never, "/api/goals": [] });
    await type(user, "abc");
    await user.click(workBox());
    await waitFor(() => expect(workRows()).toEqual(["Work area"]));

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);

    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual([]);
  });

  it.each([
    {
      how: "is refused",
      failure: refusal("The disk is full."),
      unreachable: false,
      says: "The target couldn't be saved. The disk is full.",
    },
    {
      how: "gets no answer",
      failure: new TypeError("Failed to fetch"),
      unreachable: true,
      says: "The server didn't answer when you changed the target. Turn the Work area on to see whether it was saved.",
    },
  ])("stays once to say so when a target sent as the Work area went off $how", async (row) => {
    const answer = held();
    const off: Setting = { name: "show-work", value: "off" };
    const { server, user, router, sent } = await openTarget(40, {
      "/api/health": health,
      [PUT_TARGET]: answer.answer,
      [PUT_WORK]: () => {
        server.answers[SETTINGS] = [off];
        return off;
      },
      "/api/goals": [],
    });
    const openGoals = () =>
      user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    await type(user, "30");
    // The press leaves the field, which sends what was typed.
    await user.click(workBox());
    await waitFor(() => expect(workRows()).toEqual(["Work area"]));
    await openGoals();

    answer.release(row.failure);
    if (row.unreachable) {
      await user.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });
    }
    await waitFor(() => expect(workAlerts()).toEqual([row.says]));
    expect(workRows()).toEqual(["Work area"]);
    expect(router.state.location.pathname).toBe("/settings");

    await openGoals();
    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    expect(sent()).toEqual([30]);
  });

  it("is back, and Work in the navigation, when the server refuses to turn that off", async () => {
    const answer = held();
    const { server, user } = await openTarget(40, { [PUT_WORK]: answer.answer });
    const workLinks = () => screen.queryAllByRole("link", { name: "Work" });
    // One in the rail and one in the tab bar.
    expect(workLinks()).toHaveLength(2);

    await user.click(workBox());
    await waitFor(() => expect(workIsOn()).toBe(false));
    expect(workLinks()).toEqual([]);

    // With no new answer about the settings, only the app itself can put it back.
    server.answers[SETTINGS] = never;
    answer.release(refusal("The disk is full."));
    await waitFor(() =>
      expect(workAlerts()).toEqual(["The setting couldn't be saved. The disk is full."]),
    );
    expect(workIsOn()).toBe(true);
    expect(workLinks()).toHaveLength(2);
    expect(field().value).toBe("40");
  });

  it.each([
    { what: "the same week", next: new Date(2027, 2, 10, 9, 5), path: WEEK },
    {
      what: "a new week",
      next: new Date(2027, 2, 15, 0, 1),
      path: "/api/work-sessions/week/2027-03-15",
    },
  ])("keeps the card, the draft and the line when $what can't be read", async ({ next, path }) => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { server, queryClient, user } = await openTarget(
      40,
      { [PUT_TARGET]: refusal("The disk is full.") },
      () => now,
    );
    await type(user, "30");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(workAlerts()).toHaveLength(1));
    const failed = () =>
      queryClient
        .getQueryCache()
        .findAll({ queryKey: ["work-sessions"] })
        .some(({ state }) => state.status === "error");
    expect(failed()).toBe(false);

    server.answers[path] = 500;
    now = next;
    // The screen looks at the clock as the page comes back into view.
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(failed()).toBe(true));
    expect(field().value).toBe("30");
    expect(workAlerts()).toEqual(["The target couldn't be saved. The disk is full."]);
    // Without the draft, it shows the last target that was read.
    await type(user, "40");
    await user.keyboard("{Enter}");
    await waitFor(() => expect(workAlerts()).toEqual([]));
    expect(field().value).toBe("40");
  });
});

describe("the Mentals card", () => {
  const KEPT = "Kept on the Mac Studio";
  const rowNames = (title: string) =>
    rowsOf(cardOf(title)).map((row) => textOf(row, "setting-row-name"));
  const switchOf = (name: string) => screen.getByRole("checkbox", { name });
  const isSwitchOn = (name: string) => switchOf(name).getAttribute("aria-checked") === "true";

  const NAMED = "Stress contributors";
  // In the order that the server gives them, which is neither by name nor by id.
  const sleep = { id: 3, name: "Sleep" };
  const family = { id: 5, name: "Family" };
  const money = { id: 2, name: "Money" };
  const train = { id: 9, name: "Commuting by train" };

  const PARTS = ["setting-row", "list-row", "empty-state", "quick-add"];
  /** The card from top to bottom: the names of its settings, and the texts of what is between them. */
  const shown = () =>
    [
      ...(cardOf("Mentals")?.querySelectorAll(
        PARTS.map((slot) => `[data-slot="${slot}"]`).join(),
      ) ?? []),
    ].map(
      (part) =>
        textOf(part, "setting-row-name") ?? textOf(part, "list-row-title") ?? part.textContent,
    );
  /** What `shown` gives of the field: its hidden label and its button. */
  const FIELD = "New contributorAdd contributor";
  const WITHOUT_LIST = ["Mentals", KEPT];

  const countText = () =>
    textOf(
      rowsOf(cardOf("Mentals")).find((row) => textOf(row, "setting-row-name") === NAMED),
      "setting-row-control",
    );
  const names = () =>
    [...(cardOf("Mentals")?.querySelectorAll('[data-slot="list-row-title"]') ?? [])].map(
      (title) => title.textContent,
    );
  const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: "New contributor" });
  const addButton = () =>
    screen.getByRole<HTMLButtonElement>("button", { name: "Add contributor" });
  const errors = () =>
    [...(cardOf("Mentals")?.querySelectorAll('[data-slot="field-error"]') ?? [])].map(
      (error) => error.textContent,
    );
  /** What the card says above its rows. */
  const failures = () =>
    within(cardOf("Mentals") as HTMLElement)
      .queryAllByRole("alert")
      .map((alert) => alert.textContent);

  const PUT_MENTALS = "PUT /api/settings/show-mentals";
  /** Has the server save each press of the switch. */
  function saveSwitch(server: { answers: Answers }) {
    server.answers[PUT_MENTALS] = ({ body }: StubRequest) => {
      const { value } = body as { value: OnOff };
      const saved: Setting = { name: "show-mentals", value };
      server.answers[SETTINGS] = [saved];
      return saved;
    };
  }

  /** Opens Settings with Sleep and Family on the list. The answer to a new one waits for `answer`. */
  async function openToAdd() {
    const waiting = held();
    const app = await openSettings({
      answers: { [CONTRIBUTORS]: [sleep, family], [`POST ${CONTRIBUTORS}`]: waiting.answer },
    });
    await screen.findByText("2 in the list");
    return {
      ...app,
      user: userEvent.setup(),
      answer: waiting.release,
      posts: () => app.server.requests.filter(({ method }) => method === "POST"),
      reads: () =>
        app.server.requests.filter(({ method, path }) => method === "GET" && path === CONTRIBUTORS)
          .length,
    };
  }

  it.each([
    {
      what: "the contributors in the server's order",
      contributors: [sleep, family, money],
      counted: "3 in the list",
      list: ["Sleep", "Family", "Money"],
    },
    {
      what: "that the list is empty",
      contributors: [],
      counted: "0 in the list",
      list: ["No contributors in the list."],
    },
  ])("has its switch, on by default, $what, a field and its last row", async (row) => {
    await openSettings({ answers: { [SETTINGS]: [], [CONTRIBUTORS]: row.contributors } });
    await screen.findByText(NAMED);

    expect(shown()).toEqual(["Mentals", NAMED, ...row.list, FIELD, KEPT]);
    const rows = rowsOf(cardOf("Mentals"));
    expect(rows.map((setting) => textOf(setting, "setting-row-caption"))).toEqual([
      "Shows Mentals in the navigation and its row on Today. Enzo sends no reminders.",
      "One list serves both sides. On each check-in, any of them can add to stress or relieve it.",
      "Everything in Mentals is never sent to a model.",
    ]);
    expect(rows[0]?.contains(switchOf("Mentals"))).toBe(true);
    expect(isSwitchOn("Mentals")).toBe(true);
    expect(countText()).toBe(row.counted);
    expect(field().placeholder).toBe("Add a contributor");
    expect(textOf(rows[2], "status-label")).toBe("Not shared");
  });

  it.each([
    { when: "until the contributors are read", first: never, status: "pending" },
    { when: "when they can't be read", first: 500, status: "error" },
    { when: "when they can't be read again", first: [sleep], again: 500, status: "error" },
  ])("has only its switch and where the data is kept $when", async ({ first, again, status }) => {
    const { server, queryClient } = await openSettings({ answers: { [CONTRIBUTORS]: first } });
    if (again) {
      await screen.findByText("1 in the list");
      server.answers[CONTRIBUTORS] = again;
      await act(() => queryClient.invalidateQueries());
    }

    await waitFor(() =>
      expect(queryClient.getQueryState(["stress-contributors", "list"])?.status).toBe(status),
    );
    await waitFor(() => expect(shown()).toEqual(WITHOUT_LIST));
  });

  it.each([{ by: "Enter" }, { by: "the button" }])(
    "shows a new contributor last while it is saved, and then the server's list, by $by",
    async ({ by }) => {
      const { server, user, answer, posts } = await openToAdd();

      await user.type(field(), `  Commuting by train ${by === "Enter" ? "{Enter}" : ""}`);
      if (by === "the button") {
        await user.click(addButton());
      }

      await waitFor(() => expect(names()).toEqual(["Sleep", "Family", "Commuting by train"]));
      expect(countText()).toBe("3 in the list");
      expect(field().value).toBe("");
      expect(addButton().disabled).toBe(true);
      expect(posts().map(({ path, body }) => [path, body])).toEqual([
        [CONTRIBUTORS, { name: "Commuting by train" }],
      ]);

      // Money was added on the other device meanwhile.
      server.answers[CONTRIBUTORS] = [sleep, money, family, train];
      answer(Response.json(train, { status: 201 }));
      await waitFor(() =>
        expect(names()).toEqual(["Sleep", "Money", "Family", "Commuting by train"]),
      );
      expect(countText()).toBe("4 in the list");
      await waitFor(() => expect(addButton().disabled).toBe(false));
      expect(errors()).toEqual([]);
      expect(posts()).toHaveLength(1);
    },
  );

  it.each([
    { what: "nothing typed", typed: "" },
    { what: "only spaces", typed: "   " },
  ])("asks for a name and sends nothing, with $what", async ({ typed }) => {
    const { user, posts } = await openToAdd();
    await user.click(field());
    await user.keyboard(`${typed}{Enter}`);

    expect(errors()).toEqual(["Enter a name."]);
    expect(posts()).toEqual([]);
    expect(names()).toEqual(["Sleep", "Family"]);

    await user.type(field(), "Commuting");
    expect(errors()).toEqual([]);
  });

  const taken = () =>
    Response.json(
      { error: "Another contributor has that name.", code: "name_taken" } satisfies ApiError,
      { status: 409 },
    );

  it.each([
    { what: "gives the name back", since: "", left: "sLEEP" },
    { what: "keeps what was typed since", since: "Money", left: "Money" },
  ])("says that a name is taken, and $what", async ({ since, left }) => {
    const { user, answer, reads } = await openToAdd();
    await user.type(field(), "sLEEP{Enter}");
    await waitFor(() => expect(names()).toEqual(["Sleep", "Family", "sLEEP"]));
    if (since) {
      await user.type(field(), since);
    }
    const readsBefore = reads();

    answer(taken());

    await waitFor(() => expect(errors()).toEqual(["Another contributor has that name."]));
    expect(names()).toEqual(["Sleep", "Family"]);
    expect(countText()).toBe("2 in the list");
    expect(field().value).toBe(left);
    expect(reads()).toBe(readsBefore + 1);
  });

  it("gives the name back after no answer, and says that it may be saved", async () => {
    const { user, answer } = await openToAdd();
    await user.type(field(), "Commuting by train{Enter}");
    await waitFor(() => expect(names()).toHaveLength(3));
    answer(new TypeError("Failed to fetch"));

    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(screen.getByRole("button", { name: "Try again" }));

    await waitFor(() => expect(field().value).toBe("Commuting by train"));
    expect(errors()).toEqual([
      `The server didn't answer, so "Commuting by train" may already be saved. Check the list before you add it again.`,
    ]);
  });

  it.each([
    {
      what: "goes there once it is saved",
      response: () => Response.json(train, { status: 201 }),
      to: "/goals",
    },
    { what: "stays to show why it was refused", response: taken, to: "/settings" },
  ])("holds a tap on Goals while a contributor is saved, and $what", async ({ response, to }) => {
    const { server, router, user, answer } = await openToAdd();
    server.answers["/api/goals"] = [];
    await user.type(field(), "Commuting by train{Enter}");
    await waitFor(() => expect(names()).toHaveLength(3));

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe("/settings");

    answer(response());
    if (to === "/settings") {
      await waitFor(() => expect(errors()).toEqual(["Another contributor has that name."]));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(field().value).toBe("Commuting by train");
    }
    await waitFor(() => expect(router.state.location.pathname).toBe(to));
  });

  const REFUSED = {
    answered: () => refusal("The disk is full."),
    says: "Commuting by train couldn't be added. The disk is full.",
    fieldSays: "The disk is full.",
  };
  const UNANSWERED = {
    answered: () => new TypeError("Failed to fetch"),
    fieldSays: `The server didn't answer, so "Commuting by train" may already be saved. Check the list before you add it again.`,
  };

  it.each([
    { when: "it is refused and the list can't be read again", turnsOff: false, ...REFUSED },
    { when: "it is refused once Mentals is off", turnsOff: true, ...REFUSED },
    {
      when: "no answer came and the list can't be read again",
      turnsOff: false,
      ...UNANSWERED,
      says: "The server didn't answer when you added Commuting by train, so it may already be saved.",
    },
    {
      when: "no answer came once Mentals is off",
      turnsOff: true,
      ...UNANSWERED,
      says: "The server didn't answer when you added Commuting by train. Turn Mentals on to see whether it was saved.",
    },
  ])("says above its rows why a contributor wasn't added when $when", async (row) => {
    const left = row.turnsOff ? ["Mentals"] : WITHOUT_LIST;
    const { server, queryClient, user, answer } = await openToAdd();
    saveSwitch(server);
    await user.type(field(), "Commuting by train{Enter}");
    await waitFor(() => expect(names()).toHaveLength(3));
    if (row.turnsOff) {
      await user.click(switchOf("Mentals"));
      await waitFor(() => expect(shown()).toEqual(left));
    } else {
      server.answers[CONTRIBUTORS] = 500;
    }

    const answered = row.answered();
    answer(answered);
    if (answered instanceof Error) {
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      await user.click(screen.getByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });
    }
    await waitFor(() => expect(failures()).toEqual([row.says]));
    await waitFor(() => expect(shown()).toEqual(left));

    // Once the field is back, it has the name and says why itself.
    if (row.turnsOff) {
      await user.click(switchOf("Mentals"));
    } else {
      server.answers[CONTRIBUTORS] = [sleep, family];
      await act(() => queryClient.invalidateQueries());
    }
    await waitFor(() => expect(errors()).toEqual([row.fieldSays]));
    expect(field().value).toBe("Commuting by train");
    expect(screen.queryByText(row.says)).toBeNull();
  });

  it("doesn't hold John on Settings for a contributor once Mentals is off", async () => {
    const off: Setting = { name: "show-mentals", value: "off" };
    const { server, router, user } = await openToAdd();
    server.answers["/api/goals"] = [];
    server.answers["PUT /api/settings/show-mentals"] = () => {
      server.answers[SETTINGS] = [off];
      return off;
    };
    await user.type(field(), "Commuting by train{Enter}");
    await waitFor(() => expect(names()).toHaveLength(3));
    await user.click(switchOf("Mentals"));
    await waitFor(() => expect(shown()).toEqual(["Mentals"]));

    await user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
    await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
  });

  const DELETE_FAMILY = `DELETE ${CONTRIBUTORS}/${family.id}`;
  type User = ReturnType<typeof userEvent.setup>;

  /** Opens the menu of a contributor, and gives the names of its items. */
  async function openMenu(user: User, name: string) {
    await user.click(screen.getByRole("button", { name: `Open the menu for ${name}` }));
    const items = await screen.findAllByRole("menuitem");
    return items.map(({ textContent }) => textContent);
  }

  async function pick(user: User, name: string, item: "Rename contributor" | "Remove contributor") {
    await openMenu(user, name);
    await user.click(screen.getByRole("menuitem", { name: item }));
  }

  /** Opens Settings with three on the list. The answer to removing Family waits for `answer`. */
  async function openToRemove() {
    const waiting = held();
    const app = await openSettings({
      answers: { [CONTRIBUTORS]: [sleep, family, money], [DELETE_FAMILY]: waiting.answer },
    });
    await screen.findByText("3 in the list");
    const user = userEvent.setup();
    const ask = async (name: string) => {
      await pick(user, name, "Remove contributor");
      return screen.findByRole("alertdialog", { name: "Remove this contributor?" });
    };
    return {
      ...app,
      user,
      ask,
      confirm: async (name: string) => {
        const question = await ask(name);
        await user.click(within(question).getByRole("button", { name: "Remove contributor" }));
        await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      },
      /** Ends the removal of Family. After no answer, John tries again, and the screen is back. */
      answer: async (answered: unknown) => {
        waiting.release(answered);
        if (answered instanceof Error) {
          await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
          await user.click(screen.getByRole("button", { name: "Try again" }));
          await screen.findByRole("heading", { level: 1, name: "Settings" });
        }
      },
      writes: () =>
        app.server.requests
          .filter(({ method }) => method !== "GET")
          .map(({ method, path }) => `${method} ${path}`),
    };
  }

  it("asks before it removes a contributor, which goes once the server has answered", async () => {
    const { server, user, ask, confirm, answer, writes } = await openToRemove();
    for (const name of names()) {
      expect(await openMenu(user, name ?? "")).toEqual([
        "Rename contributor",
        "Remove contributor",
      ]);
      await user.keyboard("{Escape}");
      await waitFor(() => expect(screen.queryByRole("menu")).toBeNull());
    }

    const question = await ask("Family");
    expect(question.querySelector('[data-slot="confirmation-text"]')?.textContent).toBe(
      "Family will leave the list. Check-ins that used it keep it.",
    );
    await user.click(within(question).getByRole("button", { name: "Cancel" }));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    expect(writes()).toEqual([]);
    expect(names()).toEqual(["Sleep", "Family", "Money"]);

    await confirm("Family");
    await waitFor(() => expect(writes()).toEqual([DELETE_FAMILY]));
    expect(names()).toEqual(["Sleep", "Family", "Money"]);

    server.answers[CONTRIBUTORS] = [sleep, money];
    await answer(204);
    await waitFor(() => expect(names()).toEqual(["Sleep", "Money"]));
    expect(countText()).toBe("2 in the list");
    expect(writes()).toEqual([DELETE_FAMILY]);
    expect(failures()).toEqual([]);
  });

  const GONE = {
    answered: () =>
      Response.json(
        {
          error: "There is no contributor with that number.",
          code: "not_found",
        } satisfies ApiError,
        { status: 404 },
      ),
    says: "Family couldn't be removed. There is no contributor with that number.",
  };
  const NO_ANSWER = {
    answered: () => new TypeError("Failed to fetch"),
    says: "The server didn't answer when you removed Family. The list shows whether it was saved.",
  };

  it.each([
    { how: "the server refuses", ...GONE },
    { how: "the server doesn't answer", ...NO_ANSWER },
  ])("says why one wasn't removed, over the server's list, when $how", async (row) => {
    const { server, confirm, answer } = await openToRemove();
    await confirm("Family");
    // Family is off the server's list, and Commuting by train was added on the other device.
    server.answers[CONTRIBUTORS] = [sleep, money, train];
    await answer(row.answered());

    await waitFor(() => expect(failures()).toEqual([row.says]));
    expect(names()).toEqual(["Sleep", "Money", "Commuting by train"]);
    const alert = screen.getByRole("alert");
    const firstRow = rowsOf(cardOf("Mentals"))[0] as Element;
    expect(alert.compareDocumentPosition(firstRow)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
  });

  it("says why for each of two removals that were on their way at once", async () => {
    const { server, confirm, answer } = await openToRemove();
    const sleepWaiting = held();
    server.answers[`DELETE ${CONTRIBUTORS}/${sleep.id}`] = sleepWaiting.answer;
    await confirm("Family");
    await confirm("Sleep");

    const familySays = "Family couldn't be removed. The disk is full.";
    await answer(refusal("The disk is full."));
    await waitFor(() => expect(failures()).toEqual([familySays]));
    sleepWaiting.release(refusal("The disk is full."));

    await waitFor(() =>
      expect(failures()).toEqual([familySays, "Sleep couldn't be removed. The disk is full."]),
    );
  });

  it("sends a removal once while it is on its way, and again after it was refused", async () => {
    const { server, confirm, answer, writes } = await openToRemove();
    await confirm("Family");
    await confirm("Family");
    expect(writes()).toEqual([DELETE_FAMILY]);

    await answer(refusal("The disk is full."));
    await waitFor(() =>
      expect(failures()).toEqual(["Family couldn't be removed. The disk is full."]),
    );

    server.answers[DELETE_FAMILY] = 204;
    server.answers[CONTRIBUTORS] = [sleep, money];
    await confirm("Family");
    await waitFor(() => expect(names()).toEqual(["Sleep", "Money"]));
    expect(writes()).toEqual([DELETE_FAMILY, DELETE_FAMILY]);
    expect(failures()).toEqual([]);
  });

  const renameDialog = () => screen.queryByRole("dialog", { name: "Rename contributor" });
  const nameField = () => screen.getByRole<HTMLInputElement>("textbox", { name: "Name" });
  const dialogButton = (name: string) =>
    within(renameDialog() as HTMLElement).getByRole<HTMLButtonElement>("button", { name });
  const PATCH_FAMILY = `PATCH ${CONTRIBUTORS}/${family.id}`;

  /** Opens Settings with Sleep and Family on the list, and then the dialog that renames Family. */
  async function openToRename() {
    const app = await openSettings({ answers: { [CONTRIBUTORS]: [sleep, family] } });
    await screen.findByText("2 in the list");
    const user = userEvent.setup();
    const open = async () => {
      await pick(user, "Family", "Rename contributor");
      return screen.findByRole("dialog", { name: "Rename contributor" });
    };
    return {
      ...app,
      user,
      open,
      dialog: await open(),
      /** Types a name in place of the one that is there, and sends it. */
      send: async (name: string) => {
        await user.clear(nameField());
        await user.type(nameField(), `${name}{Enter}`);
      },
      patches: () =>
        app.server.requests
          .filter(({ method }) => method === "PATCH")
          .map(({ path, body }) => [path, body]),
    };
  }

  it("renames a contributor in a dialog, which closes once the list has the new name", async () => {
    const { server, user, patches } = await openToRename();
    const waiting = held();
    server.answers[PATCH_FAMILY] = waiting.answer;
    expect(nameField().value).toBe("Family");

    await user.clear(nameField());
    await user.type(nameField(), "  Relatives ");
    await user.click(dialogButton("Rename contributor"));

    await waitFor(() => expect(dialogButton("Rename contributor").disabled).toBe(true));
    expect(dialogButton("Cancel").disabled).toBe(true);
    expect(nameField().disabled).toBe(true);
    await user.keyboard("{Escape}");
    expect(renameDialog()).not.toBeNull();

    const renamed = { ...family, name: "Relatives" };
    server.answers[CONTRIBUTORS] = [sleep, renamed];
    waiting.release(Response.json(renamed));

    await waitFor(() => expect(renameDialog()).toBeNull());
    expect(names()).toEqual(["Sleep", "Relatives"]);
    expect(patches()).toEqual([[`${CONTRIBUTORS}/${family.id}`, { name: "Relatives" }]]);
  });

  it("has what holds the names read again after a rename, and leaves a frozen snapshot", async () => {
    const { server, queryClient, send } = await openToRename();
    const ratings = [...stressRatingQueries.day("2027-03-10").queryKey];
    const week = (firstDay: string) => [
      ...snapshotQueries.period({ kind: "weekly", firstDay }).queryKey,
    ];
    queryClient.setQueryData(ratings, []);
    queryClient.setQueryData(week("2027-03-08"), { isFrozen: false });
    queryClient.setQueryData(week("2027-03-01"), { isFrozen: true });
    server.answers[PATCH_FAMILY] = { ...family, name: "Relatives" };

    await send("Relatives");

    await waitFor(() => expect(renameDialog()).toBeNull());
    const isOutOfDate = (key: string[]) => queryClient.getQueryState(key)?.isInvalidated;
    expect(isOutOfDate(ratings)).toBe(true);
    expect(isOutOfDate(week("2027-03-08"))).toBe(true);
    expect(isOutOfDate(week("2027-03-01"))).toBe(false);
  });

  it.each([
    { what: "nothing typed", typed: "" },
    { what: "only spaces", typed: "   " },
  ])("asks for a name and renames nothing, with $what", async ({ typed }) => {
    const { user, dialog, send, patches } = await openToRename();
    await send(typed);

    const error = () => dialog.querySelector('[data-slot="field-error"]')?.textContent;
    expect(error()).toBe("Enter a name.");
    expect(patches()).toEqual([]);

    await user.type(nameField(), "Relatives");
    expect(error()).toBeUndefined();
  });

  it.each([
    { whose: "another contributor", error: "Another contributor has that name." },
    {
      whose: "a removed one",
      error: "A removed contributor has that name. Add it again to use it.",
    },
  ])("keeps the dialog open with the reason for the name of $whose", async ({ error }) => {
    const { server, user, open, dialog, send } = await openToRename();
    server.answers[PATCH_FAMILY] = () =>
      Response.json({ error, code: "name_taken" } satisfies ApiError, { status: 409 });
    await send("sLEEP");

    expect((await within(dialog).findByRole("alert")).textContent).toBe(error);
    await waitFor(() => expect(nameField().disabled).toBe(false));
    expect(nameField().value).toBe("sLEEP");

    await user.click(dialogButton("Cancel"));
    await waitFor(() => expect(renameDialog()).toBeNull());
    expect(names()).toEqual(["Sleep", "Family"]);
    expect(failures()).toEqual([]);
    await open();
    expect(nameField().value).toBe("Family");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("sends nothing for the same name, but does after a rename with no answer", async () => {
    const { server, user, open, send, patches } = await openToRename();
    await send(" Family ");
    await waitFor(() => expect(renameDialog()).toBeNull());
    expect(patches()).toEqual([]);

    await open();
    server.answers[PATCH_FAMILY] = new TypeError("Failed to fetch");
    await send("Relatives");
    await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
    await user.click(screen.getByRole("button", { name: "Try again" }));
    const dialog = await screen.findByRole("dialog", { name: "Rename contributor" });
    expect(within(dialog).getByRole("alert").textContent).toBe(
      "The server didn't answer, so this change may already be saved. You can save it again.",
    );
    expect(nameField().value).toBe("Relatives");

    server.answers[PATCH_FAMILY] = family;
    await send("Family");
    await waitFor(() => expect(renameDialog()).toBeNull());
    expect(patches().map(([, body]) => body)).toEqual([{ name: "Relatives" }, { name: "Family" }]);
  });

  type Opened = Awaited<ReturnType<typeof openToRemove>>;

  it.each<{ write: string; send: (app: Opened) => Promise<void>; sent: string }>([
    {
      write: "another removal",
      send: ({ confirm }) => confirm("Sleep"),
      sent: `DELETE ${CONTRIBUTORS}/${sleep.id}`,
    },
    {
      write: "a new contributor",
      send: ({ user }) => user.type(field(), "Commuting by train{Enter}"),
      sent: `POST ${CONTRIBUTORS}`,
    },
    {
      write: "a rename",
      send: async ({ user }) => {
        await pick(user, "Sleep", "Rename contributor");
        await screen.findByRole("dialog", { name: "Rename contributor" });
        await user.type(nameField(), " at night{Enter}");
      },
      sent: `PATCH ${CONTRIBUTORS}/${sleep.id}`,
    },
    {
      write: "a press of the switch",
      send: ({ user }) => user.click(switchOf("Mentals")),
      sent: PUT_MENTALS,
    },
  ])("says why a contributor wasn't removed until $write is sent", async ({ send, sent }) => {
    const app = await openToRemove();
    app.server.answers[sent] = never;
    await app.confirm("Family");
    await app.answer(GONE.answered());
    await waitFor(() => expect(failures()).toEqual([GONE.says]));

    // A blank name sends nothing.
    await app.user.type(field(), "{Enter}");
    expect(errors()).toEqual(["Enter a name."]);
    expect(screen.queryByText(GONE.says)).not.toBeNull();

    await send(app);
    await waitFor(() => expect(app.writes()).toEqual([DELETE_FAMILY, sent]));
    await waitFor(() => expect(screen.queryByText(GONE.says)).toBeNull());
  });

  it.each([
    { when: "it is refused once Mentals is off", turnsOff: true, ...GONE, later: [] },
    {
      when: "it is refused and the list can't be read again",
      turnsOff: false,
      ...GONE,
      later: [GONE.says],
    },
    {
      when: "no answer came once Mentals is off",
      turnsOff: true,
      ...NO_ANSWER,
      says: "The server didn't answer when you removed Family. Turn Mentals on to see whether it was saved.",
      later: [],
    },
    {
      when: "no answer came and the list can't be read again",
      turnsOff: false,
      ...NO_ANSWER,
      says: "The server didn't answer when you removed Family, so it may already be removed.",
      later: [NO_ANSWER.says],
    },
  ])("says above its rows why a contributor wasn't removed when $when", async (row) => {
    const left = row.turnsOff ? ["Mentals"] : WITHOUT_LIST;
    const { server, queryClient, user, confirm, answer } = await openToRemove();
    saveSwitch(server);
    await confirm("Family");
    if (row.turnsOff) {
      await user.click(switchOf("Mentals"));
      await waitFor(() => expect(shown()).toEqual(left));
    } else {
      server.answers[CONTRIBUTORS] = 500;
    }

    await answer(row.answered());
    await waitFor(() => expect(failures()).toEqual([row.says]));
    await waitFor(() => expect(shown()).toEqual(left));

    // The switch is the next write. Without it, the line goes by the list once that is back.
    if (row.turnsOff) {
      await user.click(switchOf("Mentals"));
    } else {
      server.answers[CONTRIBUTORS] = [sleep, family, money];
      await act(() => queryClient.invalidateQueries());
    }
    await waitFor(() => expect(names()).toEqual(["Sleep", "Family", "Money"]));
    await waitFor(() => expect(failures()).toEqual(row.later));
  });

  it.each([
    {
      card: "Work",
      box: "Work area",
      name: "show-work",
      other: "Mentals",
      otherBox: "Mentals",
      otherRows: ["Mentals", NAMED, KEPT],
    },
    {
      card: "Mentals",
      box: "Mentals",
      name: "show-mentals",
      other: "Work",
      otherBox: "Work area",
      otherRows: ["Work area", "Weekly hours target", "Target history"],
    },
  ])("keeps only the switch of $card once that is off, and all of $other", async (row) => {
    const off: Setting = { name: row.name, value: "off" };
    const { server } = await openSettings({
      answers: {
        [CONTRIBUTORS]: [sleep, family],
        [`PUT /api/settings/${row.name}`]: () => {
          server.answers[SETTINGS] = [off];
          return off;
        },
      },
    });
    await screen.findByText("Target history");
    await screen.findByText("2 in the list");

    await userEvent.click(switchOf(row.box));

    await waitFor(() => expect(rowNames(row.card)).toEqual([row.box]));
    const reads = () =>
      server.requests.filter(({ method, path }) => method === "GET" && path === SETTINGS).length;
    await waitFor(() => expect(reads()).toBe(2));
    await act(async () => {});
    expect(rowNames(row.card)).toEqual([row.box]);
    // The names and the field go with Mentals, and only with it.
    expect(shown()).toEqual(
      row.card === "Mentals" ? ["Mentals"] : ["Mentals", NAMED, "Sleep", "Family", FIELD, KEPT],
    );
    expect(isSwitchOn(row.box)).toBe(false);
    expect(rowNames(row.other)).toEqual(row.otherRows);
    expect(isSwitchOn(row.otherBox)).toBe(true);
    const writes = server.requests.filter(({ method }) => method !== "GET");
    expect(writes.map(({ path, body }) => [path, body])).toEqual([
      [`/api/settings/${row.name}`, { value: "off" }],
    ]);
  });

  it("is whole again, and Mentals in the navigation, when the server refuses to turn that off", async () => {
    const answer = held();
    const { server } = await openSettings({
      answers: { "PUT /api/settings/show-mentals": answer.answer },
    });
    const links = () => screen.queryAllByRole("link", { name: "Mentals" });
    expect(links()).toHaveLength(1);
    await screen.findByText(NAMED);

    await userEvent.click(switchOf("Mentals"));
    await waitFor(() => expect(rowNames("Mentals")).toEqual(["Mentals"]));
    expect(links()).toEqual([]);

    // With no new answer about the settings, only the app itself can put it back.
    server.answers[SETTINGS] = never;
    answer.release(refusal("The disk is full."));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("The setting couldn't be saved. The disk is full.");
    expect(cardOf("Mentals")?.contains(alert)).toBe(true);
    expect(rowNames("Mentals")).toEqual(["Mentals", NAMED, KEPT]);
    expect(isSwitchOn("Mentals")).toBe(true);
    expect(links()).toHaveLength(1);
  });
});

describe("the AI card", () => {
  /** What the rows under the switch's, the key's and the model's say. */
  const rowsNow = () =>
    rowsOf(cardOf("AI"))
      .slice(3)
      .map((row) => ({
        name: textOf(row, "setting-row-name"),
        caption: textOf(row, "setting-row-caption"),
        value: textOf(row, "setting-row-control"),
      }));

  /** What they say once the cost, which is the first of them, is there. */
  async function costRows() {
    await screen.findByText("Cost this month");
    return rowsNow();
  }

  const SCRIPTED = "No model is set up, so answers are scripted and nothing is sent.";
  const modelPicker = () => screen.getByRole("combobox", { name: "Model" });

  it.each([
    {
      status: chatStatuses.present,
      model:
        "Claude Sonnet 5.6, at Anthropic. Your question, the conversation and what Enzo looked up are sent there.",
      key: "Set",
      caption: `Kept in ${KEY_FILE}.`,
      removes: "Remove key",
    },
    {
      status: chatStatuses.missing,
      model: SCRIPTED,
      key: "Not set",
      caption: `Saved to ${KEY_FILE} on the Mac Studio.`,
    },
    {
      status: chatStatuses.unusable,
      model: SCRIPTED,
      key: "Not set",
      caption: `The file ${KEY_FILE} can't be used. Save a key to replace it.`,
    },
  ])("says where questions go when the key is $status.keyState", async (expected) => {
    const { status, model, key, caption, removes = "" } = expected;
    const saved = { name: "chat-model", value: "claude-opus-5-6" };
    await openSettings({ answers: { [CHAT_STATUS]: status, [SETTINGS]: [saved] } });
    await screen.findByText("Cost this month");

    const card = cardOf("AI");
    const [heading, body, aiSwitch, row, modelRow, costRow, limitRow, ...others] = [
      ...(card?.children ?? []),
    ];
    expect(heading?.textContent).toBe("AI");
    expect(body?.getAttribute("data-slot")).toBe("card-body");
    expect(textOf(body, "card-note")).toBe(model);
    expect(textOf(aiSwitch, "setting-row-name")).toBe("Use the AI");
    // The field's own label, which only a screen reader gets, comes after the value.
    expect(
      ["name", "caption", "control"].map((part) => textOf(row, `setting-row-${part}`)),
    ).toEqual(["Anthropic key", caption, `${key}Anthropic keySave key${removes}`]);
    expect(screen.getByLabelText<HTMLInputElement>("Anthropic key").type).toBe("password");
    expect(["name", "caption"].map((part) => textOf(modelRow, `setting-row-${part}`))).toEqual([
      "Model",
      "Answers the chat when a key is set.",
    ]);
    expect(modelRow?.contains(modelPicker())).toBe(true);
    expect(modelPicker().textContent).toBe("Claude Opus 5.6");
    expect(textOf(costRow, "setting-row-name")).toBe("Cost this month");
    expect(textOf(limitRow, "setting-row-name")).toBe("Monthly limit");
    expect(others).toEqual([]);
  });

  it("follows a key that is saved on the other device while it is open", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openSettings();
    expect(textOf(cardOf("AI") ?? undefined, "card-note")).toBe(SCRIPTED);

    server.answers[CHAT_STATUS] = chatStatuses.present;
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    await screen.findByText(/^Claude Sonnet 5\.6, at Anthropic\./);
    expect(screen.getByText("Set")).toBeDefined();
  });

  describe("the model", () => {
    const PUT_MODEL = "PUT /api/settings/chat-model";
    const SONNET = "Claude Sonnet 5.6";
    const HAIKU = "Claude Haiku 5.5";
    const OTHER = "made-up-model";

    const model = (value: string): Setting => ({ name: "chat-model", value });
    const sonnet = model("claude-sonnet-5-6");
    const haiku = model("claude-haiku-5-5");
    /** What the server says once Haiku answers. */
    const haikuStatus = {
      ...chatStatuses.present,
      name: "Claude (claude-haiku-5-5)",
      displayName: HAIKU,
    };
    const aiAlerts = () =>
      within(cardOf("AI") as HTMLElement)
        .queryAllByRole("alert")
        .map((alert) => alert.textContent);

    async function openModel(answers?: Answers) {
      const app = await openSettings({
        answers: { [CHAT_STATUS]: chatStatuses.present, [SETTINGS]: [sonnet], ...answers },
      });
      const user = userEvent.setup();
      return {
        ...app,
        user,
        pick: async (name: string) => {
          await user.click(modelPicker());
          await user.click(await screen.findByRole("option", { name }));
        },
        /** What was sent to be saved, in order. */
        sent: () =>
          app.server.requests
            .filter(({ method, path }) => `${method} ${path}` === PUT_MODEL)
            .map(({ body }) => body),
      };
    }

    const THREE = [SONNET, "Claude Opus 5.6", HAIKU];
    const ON_THIS_MAC = "Gemma, on this Mac";

    it.each([
      {
        shows: SONNET,
        saved: sonnet,
        models: MODELS,
        labels: THREE,
        caption: "Answers the chat when a key is set.",
      },
      {
        shows: OTHER,
        saved: model(OTHER),
        models: [...MODELS, { id: OTHER, name: OTHER }],
        labels: [...THREE, OTHER],
        caption: "Answers the chat when a key is set.",
      },
      {
        shows: ON_THIS_MAC,
        saved: model(GEMMA.id),
        models: [...MODELS, GEMMA],
        labels: [...THREE, ON_THIS_MAC],
        caption: "Claude answers when a key is set. A model on this Mac needs none.",
      },
    ])("shows $shows, and lists what the server has to pick from", async (row) => {
      const { user } = await openModel({
        [SETTINGS]: [row.saved],
        [CHAT_STATUS]: { ...chatStatuses.present, models: row.models },
      });
      expect(modelPicker().textContent).toBe(row.shows);
      const modelRow = modelPicker().closest('[data-slot="setting-row"]') ?? undefined;
      expect(textOf(modelRow, "setting-row-caption")).toBe(row.caption);

      await user.click(modelPicker());
      await screen.findByRole("option", { name: SONNET });
      expect(screen.getAllByRole("option").map((option) => option.textContent)).toEqual(row.labels);
    });

    it("says in the card and in Chat that nothing leaves this Mac after its model is picked", async () => {
      const { server, user, pick, sent } = await openModel({
        [CHAT_STATUS]: { ...chatStatuses.missing, models: gemmaStatus.models },
        [PUT_MODEL]: model(GEMMA.id),
        "/api/conversations": [],
      });
      server.answers[SETTINGS] = [model(GEMMA.id)];
      server.answers[CHAT_STATUS] = gemmaStatus;
      await pick(ON_THIS_MAC);

      await waitFor(() =>
        expect(textOf(cardOf("AI") ?? undefined, "card-note")).toBe(
          "Gemma, on this Mac. Nothing is sent anywhere.",
        ),
      );
      expect(modelPicker().textContent).toBe(ON_THIS_MAC);
      expect(sent()).toEqual([{ value: GEMMA.id }]);

      await user.click(screen.getAllByRole("link", { name: "Chat" })[0] as HTMLElement);
      await screen.findByText(
        "Enzo changes your data only after you confirm. Gemma answers on this Mac, and nothing leaves it.",
      );
    });

    it("is named at once by the note here and in Chat after a pick", async () => {
      const { server, user, pick, sent } = await openModel({
        [PUT_MODEL]: haiku,
        "/api/conversations": [],
      });
      server.answers[SETTINGS] = [haiku];
      server.answers[CHAT_STATUS] = haikuStatus;
      await pick(HAIKU);

      // Less than the 5 seconds after which the screen asks again by itself.
      await screen.findByText(/^Claude Haiku 5\.5, at Anthropic\./, {}, { timeout: 2_000 });
      expect(modelPicker().textContent).toBe(HAIKU);
      expect(sent()).toEqual([{ value: "claude-haiku-5-5" }]);
      expect(aiAlerts()).toEqual([]);

      await user.click(screen.getAllByRole("link", { name: "Chat" })[0] as HTMLElement);
      await screen.findByText(/Questions go to Claude Haiku 5\.5 at Anthropic\.$/);
    });

    it("goes back and says why when the server refuses, until the next pick", async () => {
      const refused = held();
      const { server, pick, sent } = await openModel({ [PUT_MODEL]: refused.answer });
      await pick(HAIKU);
      await waitFor(() => expect(modelPicker().textContent).toBe(HAIKU));
      // With no new answer about the settings, only the screen itself can put it back.
      server.answers[SETTINGS] = never;
      refused.release(refusal("The disk is full."));

      await waitFor(() =>
        expect(aiAlerts()).toEqual(["The model couldn't be saved. The disk is full."]),
      );
      await waitFor(() => expect(modelPicker().textContent).toBe(SONNET));

      server.answers[PUT_MODEL] = never;
      await pick(HAIKU);
      await waitFor(() => expect(sent()).toHaveLength(2));
      expect(aiAlerts()).toEqual([]);
    });

    it.each([
      { what: "wasn't saved", saved: sonnet, status: chatStatuses.present, shows: SONNET },
      { what: "was saved after all", saved: haiku, status: haikuStatus, shows: HAIKU },
    ])("shows what the server has when no answer came and it $what", async (row) => {
      const { server, user, pick, sent } = await openModel({
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
        [PUT_MODEL]: new TypeError("Failed to fetch"),
      });
      server.answers[SETTINGS] = [row.saved];
      server.answers[CHAT_STATUS] = row.status;
      await pick(HAIKU);
      await user.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });

      await waitFor(() => expect(modelPicker().textContent).toBe(row.shows));
      await screen.findByText(new RegExp(`^${row.shows}, at Anthropic\\.`));
      expect(aiAlerts()).toEqual([
        "The server didn't answer when you changed the model. The row shows whether it was saved.",
      ]);
      expect(sent()).toHaveLength(1);
    });
  });

  describe("the key", () => {
    const PUT_KEY = "PUT /api/chat/key";
    const KEY = "sk-ant-made-up-key";
    const WRONG = "Enter the key as one run of letters, digits and signs, with no spaces.";

    const field = () => screen.getByLabelText<HTMLInputElement>("Anthropic key");
    const button = () => screen.getByRole<HTMLButtonElement>("button", { name: "Save key" });
    const keyAlerts = () =>
      within(cardOf("AI") as HTMLElement)
        .queryAllByRole("alert")
        .map((alert) => alert.textContent);

    async function openKey(answers?: Answers) {
      const app = await openSettings({ answers });
      return {
        ...app,
        user: userEvent.setup(),
        /** What was sent to be saved, in order. */
        sent: () =>
          app.server.requests
            .filter(({ method, path }) => `${method} ${path}` === PUT_KEY)
            .map(({ body }) => body),
      };
    }

    it.each(["the button", "Enter"])("is replaced by %s, which empties the field", async (by) => {
      const answer = held();
      const { user, sent } = await openKey({
        [CHAT_STATUS]: chatStatuses.present,
        [PUT_KEY]: answer.answer,
      });
      await user.type(field(), KEY);
      await (by === "Enter" ? user.keyboard("{Enter}") : user.click(button()));
      await waitFor(() => expect(sent()).toEqual([{ key: KEY }]));
      expect(button().disabled).toBe(true);
      await user.type(field(), "{Enter}");
      expect(field().value).toBe(KEY);

      answer.release(204);
      await waitFor(() => expect(field().value).toBe(""));
      expect(button().disabled).toBe(false);
      expect(sent()).toHaveLength(1);
      expect(keyAlerts()).toEqual([]);
    });

    it("has the card name Claude at once after the first save", async () => {
      const { server, user } = await openKey({ [PUT_KEY]: 204 });
      expect(screen.getByText("Not set")).toBeDefined();
      await user.type(field(), KEY);
      server.answers[CHAT_STATUS] = chatStatuses.present;
      await user.click(button());

      // Less than the 5 seconds after which the screen asks again by itself.
      await screen.findByText(/^Claude Sonnet 5\.6, at Anthropic\./, {}, { timeout: 2_000 });
      expect(screen.getByText("Set")).toBeDefined();
    });

    it("isn't saved by leaving the field", async () => {
      const { user, sent } = await openKey({ [PUT_KEY]: 204 });
      await user.type(field(), KEY);
      await user.click(document.body);

      expect(document.activeElement).not.toBe(field());
      expect(field().value).toBe(KEY);
      expect(sent()).toEqual([]);
    });

    it("is sent without the spaces that were pasted around it", async () => {
      const { user, sent } = await openKey({ [PUT_KEY]: 204 });
      await user.click(field());
      await user.paste(`  ${KEY} \n`);
      await user.click(button());

      await waitFor(() => expect(sent()).toEqual([{ key: KEY }]));
      await waitFor(() => expect(field().value).toBe(""));
    });

    it.each([
      ["nothing", ""],
      ["a space inside", "sk-ant made-up-key"],
      ["513 characters", "k".repeat(513)],
    ])("isn't sent when it is %s, and the field says what to enter", async (_what, typed) => {
      const { user, sent } = await openKey({ [PUT_KEY]: 204 });
      await user.click(field());
      if (typed !== "") {
        await user.paste(typed);
      }
      await user.click(button());

      expect(screen.getByText(WRONG)).toBeDefined();
      expect(field().value).toBe(typed);
      expect(sent()).toEqual([]);

      await user.type(field(), "k");
      expect(screen.queryByText(WRONG)).toBeNull();
    });

    it("says that it couldn't be saved and keeps what was typed, until it is sent again", async () => {
      const { server, user, sent } = await openKey({
        [PUT_KEY]: refusal("The key couldn't be saved."),
      });
      await user.type(field(), KEY);
      await user.click(button());

      await waitFor(() => expect(keyAlerts()).toEqual(["The key couldn't be saved."]));
      // Under the heading and the note on where questions go, and above the rows.
      const [, , body, row] = [...(cardOf("AI")?.children ?? [])];
      expect(body?.textContent).toBe("The key couldn't be saved.");
      expect(row?.getAttribute("data-slot")).toBe("setting-row");
      expect(field().value).toBe(KEY);

      server.answers[PUT_KEY] = never;
      await user.click(button());
      await waitFor(() => expect(sent()).toHaveLength(2));
      expect(keyAlerts()).toEqual([]);
    });

    it("says that it may not be saved when no answer came, and keeps what was typed", async () => {
      const { user } = await openKey({
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
        [PUT_KEY]: new TypeError("Failed to fetch"),
      });
      await user.type(field(), KEY);
      await user.click(button());
      await user.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });

      expect(keyAlerts()).toEqual([
        "The server didn't answer when you saved the key, so it may not be saved. Save it again.",
      ]);
      expect(field().value).toBe(KEY);
    });

    const UNSAVED = "This key isn't saved. Save it, or leave again to drop it.";

    it("stays once to say that it isn't saved, each time that something else is typed", async () => {
      const { router, user, sent } = await openKey({ [PUT_KEY]: 204, "/api/goals": [] });
      const press = () =>
        user.click(screen.getAllByRole("link", { name: "Goals" })[0] as HTMLElement);
      await user.type(field(), KEY);

      await press();
      await screen.findByText(UNSAVED);
      expect(router.state.location.pathname).toBe("/settings");
      expect(field().value).toBe(KEY);

      await user.type(field(), "2");
      expect(screen.queryByText(UNSAVED)).toBeNull();
      await press();
      await screen.findByText(UNSAVED);
      expect(router.state.location.pathname).toBe("/settings");

      await press();
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
      expect(sent()).toEqual([]);
    });

    it("goes to another screen once it is saved", async () => {
      const answer = held();
      const { router, user, sent } = await openKey({ [PUT_KEY]: answer.answer, "/api/goals": [] });
      await user.type(field(), `${KEY}{Enter}`);
      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(sent()).toHaveLength(1));
      await act(async () => {});
      expect(router.state.location.pathname).toBe("/settings");

      answer.release(204);
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    });

    it("goes once it is saved, also when it was changed and put back meanwhile", async () => {
      const answer = held();
      const { router, user, sent } = await openKey({ [PUT_KEY]: answer.answer, "/api/goals": [] });
      await user.type(field(), `${KEY}{Enter}`);
      await waitFor(() => expect(sent()).toHaveLength(1));
      await user.type(field(), "2{Backspace}");
      void router.navigate({ to: "/goals" });
      await act(async () => {});
      expect(screen.queryByText(UNSAVED)).toBeNull();
      expect(router.state.location.pathname).toBe("/settings");

      answer.release(204);
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    });

    const MAYBE =
      "This key may not be saved. Save it again, or leave again to go on without checking.";
    const OTHER = "sk-ant-made-up-other";

    type User = ReturnType<typeof userEvent.setup>;
    type Ending = "saved" | "refused" | "no answer";

    /** Types a key in place of what the field has, sends it, and waits until that has ended. */
    async function saveAs(ending: Ending, key: string, user: User, answers: Answers) {
      answers["/api/health"] = { ok: true, today: "2027-03-10", todayIsOpen: true };
      answers[PUT_KEY] = {
        saved: 204,
        refused: refusal("The key couldn't be saved."),
        "no answer": new TypeError("Failed to fetch"),
      }[ending];
      await user.clear(field());
      await user.type(field(), `${key}{Enter}`);
      if (ending === "saved") {
        await waitFor(() => expect(field().value).toBe(""));
      } else if (ending === "refused") {
        await waitFor(() => expect(keyAlerts()).toEqual(["The key couldn't be saved."]));
      } else {
        await user.click(await screen.findByRole("button", { name: "Try again" }));
        await screen.findByRole("heading", { level: 1, name: "Settings" });
      }
    }

    it.each<{ what: string; saves: [string, Ending][]; typedAgain: boolean }>([
      { what: "got no answer", saves: [[KEY, "no answer"]], typedAgain: false },
      { what: "got no answer and is typed again", saves: [[KEY, "no answer"]], typedAgain: true },
      {
        what: "got no answer and was then refused",
        saves: [
          [KEY, "no answer"],
          [KEY, "refused"],
        ],
        typedAgain: false,
      },
      {
        what: "was saved and then refused",
        saves: [
          [KEY, "saved"],
          [KEY, "refused"],
        ],
        typedAgain: false,
      },
      {
        what: "was saved before another was refused",
        saves: [
          [KEY, "saved"],
          [OTHER, "refused"],
        ],
        typedAgain: true,
      },
      {
        what: "was saved before another got no answer",
        saves: [
          [KEY, "saved"],
          [OTHER, "no answer"],
        ],
        typedAgain: true,
      },
    ])("stays once to say that it may not be saved when it $what", async (row) => {
      const { server, router, user } = await openKey({ "/api/goals": [] });
      for (const [key, ending] of row.saves) {
        await saveAs(ending, key, user, server.answers);
      }
      if (row.typedAgain) {
        await user.clear(field());
        await user.type(field(), KEY);
      }

      void router.navigate({ to: "/goals" });
      await screen.findByText(MAYBE);
      expect(screen.queryByText(UNSAVED)).toBeNull();
      expect(router.state.location.pathname).toBe("/settings");
      expect(field().value).toBe(KEY);

      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    });

    it("isn't saved once another that was on its way has replaced it", async () => {
      const answer = held();
      const { server, router, user, sent } = await openKey({ "/api/goals": [] });
      await saveAs("no answer", KEY, user, server.answers);
      server.answers[PUT_KEY] = answer.answer;
      await user.clear(field());
      await user.type(field(), `${OTHER}{Enter}`);
      await waitFor(() => expect(sent()).toHaveLength(2));
      await user.clear(field());
      await user.type(field(), KEY);
      answer.release(204);
      await waitFor(() => expect(button().disabled).toBe(false));

      void router.navigate({ to: "/goals" });
      await screen.findByText(UNSAVED);
      expect(screen.queryByText(MAYBE)).toBeNull();
      expect(field().value).toBe(KEY);
    });

    it("stays when another key is typed while another screen waits for the save", async () => {
      const answer = held();
      const { router, user, sent } = await openKey({ [PUT_KEY]: answer.answer, "/api/goals": [] });
      await user.type(field(), `${KEY}{Enter}`);
      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(sent()).toHaveLength(1));
      await user.type(field(), "2");

      answer.release(204);
      await screen.findByText(UNSAVED);
      expect(router.state.location.pathname).toBe("/settings");
      expect(field().value).toBe(`${KEY}2`);
    });

    it("stays once when the save that another screen waits for fails", async () => {
      const answer = held();
      const { router, user, sent } = await openKey({ [PUT_KEY]: answer.answer, "/api/goals": [] });
      await user.type(field(), `${KEY}{Enter}`);
      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(sent()).toHaveLength(1));

      answer.release(refusal("The key couldn't be saved."));
      await screen.findByText(UNSAVED);
      expect(keyAlerts()).toEqual(["The key couldn't be saved."]);
      expect(router.state.location.pathname).toBe("/settings");
      expect(field().value).toBe(KEY);

      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    });

    const DELETE_KEY = "DELETE /api/chat/key";
    const removeButton = () =>
      screen.queryByRole<HTMLButtonElement>("button", { name: "Remove key" });

    /** Opens the question of whether to remove the key. */
    async function askToRemove(user: User) {
      await user.click(removeButton() as HTMLElement);
      return screen.findByRole("alertdialog", { name: "Remove the Anthropic key?" });
    }

    async function removeKey(user: User) {
      const question = await askToRemove(user);
      await user.click(within(question).getByRole("button", { name: "Remove key" }));
    }

    const removals = (requests: StubRequest[]) =>
      requests.filter(({ method, path }) => `${method} ${path}` === DELETE_KEY);

    it("stays when John cancels its removal", async () => {
      const { server, user } = await openKey({
        [CHAT_STATUS]: chatStatuses.present,
        [DELETE_KEY]: 204,
      });
      const question = await askToRemove(user);
      expect(question.querySelector('[data-slot="confirmation-text"]')?.textContent).toBe(
        "The key's file will be deleted, and the chat plays a scripted answer until you save another key.",
      );
      await user.click(within(question).getByRole("button", { name: "Cancel" }));

      await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
      expect(removals(server.requests)).toEqual([]);
      expect(screen.getByText("Set")).toBeDefined();
      expect(removeButton()).not.toBeNull();
    });

    it("is removed once John confirms, and Settings and Chat then say so", async () => {
      const answer = held();
      const { server, router, user, sent } = await openKey({
        [CHAT_STATUS]: chatStatuses.present,
        [DELETE_KEY]: answer.answer,
        "/api/conversations": [],
      });
      await removeKey(user);
      await waitFor(() => expect(removals(server.requests)).toHaveLength(1));
      // Neither is sent while the other is on its way.
      expect(button().disabled).toBe(true);
      await waitFor(() => expect(removeButton()?.disabled).toBe(true));
      await user.type(field(), `${KEY}{Enter}`);
      expect(sent()).toEqual([]);
      await user.clear(field());

      server.answers[CHAT_STATUS] = chatStatuses.missing;
      answer.release(204);

      // Less than the 5 seconds after which the screen asks again by itself.
      await screen.findByText(SCRIPTED, {}, { timeout: 2_000 });
      expect(screen.getByText("Not set")).toBeDefined();
      expect(removeButton()).toBeNull();
      expect(removals(server.requests)).toHaveLength(1);
      expect(keyAlerts()).toEqual([]);

      void router.navigate({
        to: "/chat/{-$conversationId}",
        params: { conversationId: undefined },
      });
      await screen.findByText(
        "No key is set up, so answers are scripted. Enter an Anthropic key in Settings.",
      );
    });

    it("is still set when it can't be removed, and the card says so once, until a save", async () => {
      const { server, user, sent } = await openKey({
        [CHAT_STATUS]: chatStatuses.present,
        [PUT_KEY]: refusal("The key couldn't be saved."),
        [DELETE_KEY]: refusal("The key couldn't be removed."),
      });
      await user.type(field(), `${KEY}{Enter}`);
      await waitFor(() => expect(keyAlerts()).toEqual(["The key couldn't be saved."]));

      await removeKey(user);
      await waitFor(() => expect(keyAlerts()).toEqual(["The key couldn't be removed."]));
      expect(screen.getByText("Set")).toBeDefined();
      expect(field().value).toBe(KEY);

      server.answers[PUT_KEY] = never;
      await user.click(button());
      await waitFor(() => expect(sent()).toHaveLength(2));
      expect(keyAlerts()).toEqual([]);
    });

    it("may be removed when no answer came, and the card says where that shows", async () => {
      const { user } = await openKey({
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
        [CHAT_STATUS]: chatStatuses.present,
        [DELETE_KEY]: new TypeError("Failed to fetch"),
      });
      await removeKey(user);
      await user.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });

      expect(keyAlerts()).toEqual([
        "The server didn't answer when you removed the key. Its row shows whether it is still set.",
      ]);
    });

    it.each<{ how: string; ends: unknown; says?: string }>([
      { how: "goes once it is removed", ends: 204 },
      {
        how: "stays once to say that it couldn't be removed",
        ends: refusal("The key couldn't be removed."),
        says: "The key couldn't be removed.",
      },
      {
        how: "stays once to say that no answer came",
        ends: new TypeError("Failed to fetch"),
        says: "The server didn't answer when you removed the key. Its row shows whether it is still set.",
      },
    ])("$how, when John leaves while its removal is on its way", async ({ ends, says }) => {
      const answer = held();
      const { server, router, user } = await openKey({
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
        [CHAT_STATUS]: chatStatuses.present,
        [DELETE_KEY]: answer.answer,
        "/api/goals": [],
      });
      await removeKey(user);
      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(removals(server.requests)).toHaveLength(1));
      await act(async () => {});
      expect(router.state.location.pathname).toBe("/settings");

      answer.release(ends);
      if (says !== undefined) {
        if (ends instanceof Error) {
          await user.click(await screen.findByRole("button", { name: "Try again" }));
          await screen.findByRole("heading", { level: 1, name: "Settings" });
        }
        await waitFor(() => expect(keyAlerts()).toEqual([says]));
        expect(router.state.location.pathname).toBe("/settings");
        void router.navigate({ to: "/goals" });
      }
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    });

    it("is judged by its removal when John leaves while that is on its way", async () => {
      const answer = held();
      const { server, router, user } = await openKey({
        [CHAT_STATUS]: chatStatuses.present,
        [DELETE_KEY]: answer.answer,
        "/api/goals": [],
      });
      await saveAs("no answer", KEY, user, server.answers);
      await removeKey(user);
      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(removals(server.requests)).toHaveLength(1));
      await act(async () => {});
      expect(screen.queryByText(MAYBE)).toBeNull();

      answer.release(204);
      await screen.findByText(UNSAVED);
      expect(screen.queryByText(MAYBE)).toBeNull();
      expect(router.state.location.pathname).toBe("/settings");
    });

    it.each<{ what: string; ending: Ending; warnedBefore: boolean }>([
      { what: "was saved, removed and typed again", ending: "saved", warnedBefore: false },
      {
        what: "may have been saved, and was then removed",
        ending: "no answer",
        warnedBefore: true,
      },
    ])("stays once to say that it isn't saved when it $what", async (row) => {
      const { server, router, user } = await openKey({
        [CHAT_STATUS]: chatStatuses.present,
        [DELETE_KEY]: 204,
        "/api/goals": [],
      });
      await saveAs(row.ending, KEY, user, server.answers);
      if (row.warnedBefore) {
        void router.navigate({ to: "/goals" });
        await screen.findByText(MAYBE);
      }
      await removeKey(user);
      await waitFor(() => expect(removals(server.requests)).toHaveLength(1));
      await waitFor(() => expect(button().disabled).toBe(false));
      expect(screen.queryByText(MAYBE)).toBeNull();
      if (!row.warnedBefore) {
        await user.type(field(), KEY);
      }

      void router.navigate({ to: "/goals" });
      await screen.findByText(UNSAVED);
      expect(router.state.location.pathname).toBe("/settings");
      expect(field().value).toBe(KEY);

      void router.navigate({ to: "/goals" });
      await waitFor(() => expect(router.state.location.pathname).toBe("/goals"));
    });
  });

  const CAPTION =
    "Worked out from the tokens used. An answer that was stopped or failed may be missing.";
  const LIMIT = "Monthly limit";
  const LIMIT_CAPTION =
    "The chat stops once this month's cost reaches it. Leave it empty for no limit.";
  // The field's own label, which only a screen reader gets, and its unit.
  const LIMIT_CONTROL = `${LIMIT}dollars a month`;

  it.each<{ dollars: number; value: string; unpriced: string[]; models?: string }>([
    { dollars: 1.24, value: "$1.24", unpriced: [] },
    { dollars: 0, value: "$0.00", unpriced: ["made-up-a"], models: "made-up-a" },
    {
      dollars: 0.004,
      value: "Less than $0.01",
      unpriced: ["made-up-a", "made-up-b"],
      models: "made-up-a and made-up-b",
    },
    {
      dollars: 12,
      value: "$12.00",
      unpriced: ["made-up-a", "made-up-b", "made-up-c"],
      models: "made-up-a, made-up-b and made-up-c",
    },
  ])("shows a cost of $dollars as $value, with no price for $unpriced", async (row) => {
    await openSettings({ answers: { [COST]: cost(row.dollars, row.unpriced) } });

    const adds = (text: string) => (row.models ? ` Calls to ${row.models} ${text}` : "");
    expect(await costRows()).toEqual([
      {
        name: "Cost this month",
        caption: `${CAPTION}${adds("aren't counted, since Enzo has no price for them.")}`,
        value: row.value,
      },
      {
        name: LIMIT,
        caption: `${LIMIT_CAPTION}${adds("have no price, so the limit can't stop them.")}`,
        value: LIMIT_CONTROL,
      },
    ]);
  });

  it("has no cost row when the cost can't be read, and the rest of Settings is there", async () => {
    const { queryClient } = await openSettings({ answers: { [COST]: 500 } });
    await waitFor(() =>
      expect(queryClient.getQueryState(["chat-cost", "this-month"])?.status).toBe("error"),
    );

    expect(rowsOf(cardOf("AI")).map((row) => textOf(row, "setting-row-name"))).toEqual([
      "Use the AI",
      "Anthropic key",
      "Model",
      LIMIT,
    ]);
    expect(rowsNow()).toEqual([{ name: LIMIT, caption: LIMIT_CAPTION, value: LIMIT_CONTROL }]);
    expect(cardOf("Data")).not.toBeNull();
  });

  describe("the monthly limit", () => {
    const PUT_LIMIT = "PUT /api/settings/ai-monthly-limit";
    const WRONG = "Enter an amount above 0 with at most two decimals, or leave it empty.";

    const limit = (value: string): Setting => ({ name: "ai-monthly-limit", value });
    const field = () => screen.getByRole<HTMLInputElement>("textbox", { name: LIMIT });
    const aiAlerts = () =>
      within(cardOf("AI") as HTMLElement)
        .queryAllByRole("alert")
        .map((alert) => alert.textContent);

    async function openLimit(saved: string, answers?: Answers) {
      const app = await openSettings({
        answers: { [SETTINGS]: [count("on"), limit(saved)], ...answers },
      });
      return {
        ...app,
        user: userEvent.setup(),
        /** What was sent to be saved, in order. */
        sent: () =>
          app.server.requests
            .filter(({ method, path }) => `${method} ${path}` === PUT_LIMIT)
            .map(({ body }) => (body as SetSetting).value),
      };
    }

    async function type(user: ReturnType<typeof userEvent.setup>, text: string) {
      await user.clear(field());
      if (text !== "") {
        await user.type(field(), text);
      }
    }

    it.each([
      { saved: "off", value: "" },
      { saved: "0.01", value: "0.01" },
    ])("shows a limit of $saved as '$value'", async ({ saved, value }) => {
      await openLimit(saved);

      expect(field().value).toBe(value);
      expect(aiAlerts()).toEqual([]);
    });

    it.each([
      { by: "{Enter}", typed: "5.00", sends: "5", shows: "5" },
      { by: "{Tab}", typed: " 0.01 ", sends: "0.01", shows: "0.01" },
      { by: "{Enter}", typed: "", sends: "off", shows: "" },
      { by: "{Tab}", typed: "", sends: "off", shows: "" },
      // Enter, and then leaving the field before the screen has rendered anything.
      { by: "{Enter}{Tab}", typed: "5", sends: "5", shows: "5" },
    ])("saves '$typed' once by $by", async ({ by, typed, sends, shows }) => {
      const { server, user, sent } = await openLimit("40");
      const answer = held();
      server.answers[PUT_LIMIT] = answer.answer;

      await type(user, typed);
      expect(sent()).toEqual([]);
      await user.keyboard(by);
      await waitFor(() => expect(sent()).toEqual([sends]));
      // Leaves the field, if it hasn't already, while the answer is on its way.
      await user.click(document.body);
      expect(field().value).toBe(typed);

      server.answers[SETTINGS] = [count("on"), limit(sends)];
      answer.release(limit(sends));
      const reads = () =>
        server.requests.filter(({ method, path }) => method === "GET" && path === SETTINGS).length;
      await waitFor(() => expect(reads()).toBe(2));
      await waitFor(() => expect(field().value).toBe(shows));
      await user.click(field());
      await user.tab();

      expect(field().value).toBe(shows);
      expect(sent()).toEqual([sends]);
      expect(aiAlerts()).toEqual([]);
    });

    it("sends nothing for '40.0' when the limit is 40", async () => {
      const { user, sent } = await openLimit("40");

      await type(user, "40.0");
      await user.tab();

      await waitFor(() => expect(field().value).toBe("40"));
      expect(sent()).toEqual([]);
    });

    it("keeps what is typed while a save is on its way, and saves it after that one", async () => {
      const { server, user, sent } = await openLimit("40");
      const answers = [held(), held()];
      let asked = 0;
      server.answers[PUT_LIMIT] = () => answers[asked++]?.answer();

      await type(user, "30");
      await user.keyboard("{Enter}");
      await waitFor(() => expect(sent()).toEqual(["30"]));
      // The limit that is still the saved one, which the first save is about to change.
      await type(user, "40");
      await user.keyboard("{Enter}");

      server.answers[SETTINGS] = [count("on"), limit("30")];
      answers[0]?.release(limit("30"));
      await waitFor(() => expect(sent()).toEqual(["30", "40"]));
      expect(field().value).toBe("40");

      server.answers[SETTINGS] = [count("on"), limit("40")];
      answers[1]?.release(limit("40"));
      await act(async () => {});
      await user.tab();
      expect(field().value).toBe("40");
      expect(sent()).toEqual(["30", "40"]);
    });

    it.each(["abc", "off", "0", "-1", "0.001", "1,5"])(
      "doesn't send '%s', and says what to enter",
      async (typed) => {
        const { user, sent } = await openLimit("40");

        await type(user, typed);
        expect(screen.queryByText(WRONG)).toBeNull();
        await user.keyboard("{Enter}");
        await screen.findByText(WRONG);
        await user.tab();

        expect(screen.getByText(WRONG)).toBeDefined();
        expect(field().value).toBe(typed);
        expect(sent()).toEqual([]);

        await user.type(field(), "1");
        expect(screen.queryByText(WRONG)).toBeNull();
      },
    );

    it("says why and keeps what was typed when the server refuses, and tries again", async () => {
      const { server, user, sent } = await openLimit("40", {
        [PUT_LIMIT]: refusal("The disk is full."),
      });
      await type(user, "30");
      // With no new answer about the settings, only the screen itself can let John try again.
      server.answers[SETTINGS] = never;
      await user.keyboard("{Enter}");

      const says = "The limit couldn't be saved. The disk is full.";
      await waitFor(() => expect(aiAlerts()).toEqual([says]));
      // Under the heading and the note on where questions go, and above the rows.
      const [, , body, row] = [...(cardOf("AI")?.children ?? [])];
      expect(body?.textContent).toBe(says);
      expect(row?.getAttribute("data-slot")).toBe("setting-row");
      expect(field().value).toBe("30");

      server.answers[PUT_LIMIT] = never;
      await user.keyboard("{Enter}");
      await waitFor(() => expect(sent()).toEqual(["30", "30"]));
      expect(aiAlerts()).toEqual([]);
      expect(field().value).toBe("30");
    });

    it.each([
      { saved: "40", what: "wasn't saved" },
      { saved: "30", what: "was saved after all" },
    ])("shows what the server has when no answer came and it $what", async ({ saved }) => {
      const { server, user, sent } = await openLimit("40", {
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
        [PUT_LIMIT]: new TypeError("Failed to fetch"),
      });
      await type(user, "30");
      server.answers[SETTINGS] = [count("on"), limit(saved)];
      await user.keyboard("{Enter}");
      await user.click(await screen.findByRole("button", { name: "Try again" }));
      await screen.findByRole("heading", { level: 1, name: "Settings" });

      await waitFor(() => expect(field().value).toBe(saved));
      expect(aiAlerts()).toEqual([
        "The server didn't answer when you changed the limit. The field shows whether it was saved.",
      ]);
      expect(sent()).toEqual(["30"]);
    });

    it("doesn't send what is half typed when the unreachable screen hides it", async () => {
      const { server, queryClient, user, sent } = await openLimit("40", {
        "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
        [PUT_LIMIT]: limit("3"),
      });
      await type(user, "3");

      server.answers["/api/backups"] = new TypeError("Failed to fetch");
      await act(() => queryClient.invalidateQueries());
      await screen.findByRole("heading", { name: "Can't reach the Mac Studio" });
      server.answers["/api/backups"] = { lastBackupAt: null };
      await user.click(screen.getByRole("button", { name: "Try again" }));

      await screen.findByRole("heading", { level: 1, name: "Settings" });
      expect(field().value).toBe("3");
      expect(sent()).toEqual([]);
    });
  });

  it.each([
    { server: "moves on with it", minutesBehind: 0 },
    { server: "is a moment behind", minutesBehind: 1 },
  ])("starts again when a month begins while it is open and the server $server", async (row) => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let clock = new Date(2027, 2, 31, 23, 59);
    const { server } = await openSettings({
      now: () => clock,
      answers: { [COST]: cost(1.24) },
    });
    const value = async () => (await costRows())[0]?.value;
    expect(await value()).toBe("$1.24");
    const passMinute = async () => {
      clock = new Date(clock.getTime() + 60_000);
      await act(() => vi.advanceTimersByTimeAsync(60_000));
    };

    for (let minute = 0; minute < row.minutesBehind; minute++) {
      await passMinute();
      expect(await value()).toBe("$1.24");
    }
    server.answers[COST] = cost(0);
    await passMinute();

    await waitFor(async () => expect(await value()).toBe("$0.00"));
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
    stressContributors: [{ id: 1, name: "Work", removedAt: null }],
    stressRatingContributors: [{ id: 1, ratingId: 1, contributorId: 1, side: "adding" }],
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
    chatChanges: [],
    chatUndoRecords: [],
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

    // The screen reads the settings, the last backup, the chat's status and cost, the targets,
    // the contributors and the week as it opens.
    expect(server.requests.map(({ method, path }) => `${method} ${path}`).sort()).toEqual([
      "GET /api/backups",
      `GET ${COST}`,
      `GET ${CHAT_STATUS}`,
      "GET /api/export",
      `GET ${TARGETS}`,
      "GET /api/settings",
      `GET ${CONTRIBUTORS}`,
      `GET ${WEEK}`,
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
      answers: {
        "/api/goals/12": goal,
        "/api/backups": noAnswer,
        [SETTINGS]: [],
        [CHAT_STATUS]: chatStatuses.missing,
      },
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
