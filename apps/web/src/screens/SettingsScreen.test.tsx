import { screen, within } from "@testing-library/react";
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

async function openSettings() {
  const app = renderApp({ path: "/settings" });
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
