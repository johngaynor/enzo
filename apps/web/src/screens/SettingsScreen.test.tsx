import { act, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Density, type Mode, saveDensity, saveMode, startLook } from "../look.ts";
import { renderApp } from "../test/renderApp.tsx";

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

/** When a backup was made at 02:00 on a day, in local time as the screen shows it. */
const madeAt = (year: number, month: number, day: number) =>
  new Date(year, month, day, 2, 0).toISOString();

async function openSettings({
  lastBackupAt = madeAt(2027, 2, 10),
  now,
}: {
  lastBackupAt?: string | null;
  now?: Date;
} = {}) {
  const app = renderApp({
    path: "/settings",
    now,
    answers: { "/api/backups": { lastBackupAt } },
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
      // The screen reads the last backup as it opens. The look isn't sent.
      expect(server.requests.map(({ method, path }) => `${method} ${path}`)).toEqual([
        "GET /api/backups",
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
    "shows the last backup, made $when, over the connection in the last card",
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
      // Only a time is small and muted. The sentence is plain text.
      expect(textOf(rows[0], "setting-time")).toBe(time);
    },
  );

  const noAnswer = new TypeError("Failed to fetch");

  const visiblyConnected = () =>
    screen.queryAllByText("Connected").filter((word) => !word.closest("[hidden]"));

  it("shows the unreachable screen when it opens and gets no answer", async () => {
    renderApp({ path: "/yesterday", answers: { "/api/backups": noAnswer } });
    await screen.findByRole("heading", { level: 1, name: "Yesterday" });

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
