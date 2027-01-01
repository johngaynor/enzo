import type { Export } from "@enzo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Density, type Mode, saveDensity, saveMode, startLook } from "../look.ts";
import { type Answers, renderApp } from "../test/renderApp.tsx";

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

async function openSettings(answers: Answers = {}) {
  const app = renderApp({ path: "/settings", answers });
  await screen.findByRole("heading", { level: 1, name: "Settings" });
  return app;
}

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

    const card = screen
      .getByRole("heading", { level: 2, name: "Look" })
      .closest<HTMLElement>('[data-slot="card"]');
    expect(card?.closest('[data-slot="card-stack"]')).not.toBeNull();

    const rows = [...(card?.querySelectorAll('[data-slot="setting-row"]') ?? [])];
    const textOf = (row: Element, slot: string) =>
      row.querySelector(`[data-slot="${slot}"]`)?.textContent;
    expect(
      rows.map((row) => ({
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
      expect(server.requests).toEqual([]);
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
    snapshots: [
      {
        id: 1,
        kind: "weekly",
        periodStart: "2027-03-01",
        frozenAt: MOMENT,
        content: { goals: [{ id: 1, title: "Run a half marathon" }], note: null },
      },
    ],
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

  const dataCard = () => {
    const card = screen
      .getByRole("heading", { level: 2, name: "Data" })
      .closest<HTMLElement>('[data-slot="card"]');
    if (!card) {
      throw new Error("The Data heading is in no card");
    }
    return card;
  };

  it("has a row in the last card, with a download icon on its button", async () => {
    await openSettings();

    const card = dataCard();
    expect(card.closest('[data-slot="card-stack"]')?.lastElementChild).toBe(card);

    const row = exportButton().closest('[data-slot="setting-row"]');
    expect(row?.closest('[data-slot="card"]')).toBe(card);
    expect(row?.querySelector('[data-slot="setting-row-name"]')?.textContent).toBe("Export");
    expect(row?.querySelector('[data-slot="setting-row-caption"]')?.textContent).toBe(
      "Everything in Enzo as one JSON file.",
    );
    expect(exportButton().querySelector("svg.lucide-download")).not.toBeNull();
  });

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
    const { server } = await openSettings({ "/api/export": () => waiting });
    expect(exportButton().disabled).toBe(false);

    await userEvent.click(exportButton());
    await waitFor(() => expect(exportButton().disabled).toBe(true));
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(saved).toEqual([]);

    giveAnswer(answer);
    await waitFor(() => expect(exportButton().disabled).toBe(false));

    expect(server.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
      "GET /api/export",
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
      "/api/export": row.answer,
      "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
    });

    await userEvent.click(exportButton());
    if (row.unreachable) {
      await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    }

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(row.says);
    const [heading, body, setting] = [...dataCard().children];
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
