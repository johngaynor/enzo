import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { stubServer } from "./test/renderApp.tsx";

const html = document.documentElement;

/** What the page looks like now. */
const shown = () => ({ dark: html.classList.contains("dark"), density: html.dataset.density });

/** Sets the page to something the module has to change. */
function showFirst(look: { dark: boolean; density: string }) {
  html.classList.toggle("dark", look.dark);
  html.dataset.density = look.density;
}

/** This device's storage. Node's own `localStorage` can hide jsdom's, so the tests bring one. */
function stubStorage() {
  const values = new Map<string, string>();
  const storage = {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      values.set(key, value);
    },
  };
  vi.stubGlobal("localStorage", storage);
  return { values, storage };
}

/** Makes `localStorage` itself throw, as a browser that blocks site data does. */
function blockStorage() {
  // stubStorage ran first, so unstubbing the globals takes this away too.
  Object.defineProperty(window, "localStorage", {
    configurable: true,
    get: () => {
      throw new DOMException("Blocked", "SecurityError");
    },
  });
}

/** The device's own mode, which jsdom doesn't have. */
function stubDevice(startsDark: boolean) {
  let dark = startsDark;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (media: string) => ({
    get matches() {
      return media === "(prefers-color-scheme: dark)" && dark;
    },
    addEventListener: (type: string, listener: () => void) => {
      if (type === "change") {
        listeners.add(listener);
      }
    },
  }));
  return {
    setDark: (next: boolean) => {
      dark = next;
      for (const listener of listeners) {
        listener();
      }
    },
  };
}

/** Starts the module as a newly opened page does, with nothing kept in memory. */
async function open() {
  vi.resetModules();
  const look = await import("./look.ts");
  look.startLook();
  return look;
}

let values: Map<string, string>;
let storage: ReturnType<typeof stubStorage>["storage"];

beforeEach(() => {
  ({ values, storage } = stubStorage());
  stubDevice(false);
});

afterEach(() => {
  html.classList.remove("dark");
  delete html.dataset.density;
});

describe("opening", () => {
  it.each([
    { name: "nothing is saved", arrange: () => {} },
    {
      name: "the saved values aren't choices",
      arrange: () => {
        values.set("enzo-mode", "sepia");
        values.set("enzo-density", "");
      },
    },
    {
      name: "reading a value throws",
      arrange: () => {
        storage.getItem = () => {
          throw new Error("Can't read");
        };
      },
    },
    { name: "the browser blocks storage", arrange: blockStorage },
  ])("is dark and compact when $name", async ({ arrange }) => {
    arrange();
    showFirst({ dark: false, density: "comfortable" });

    const look = await open();

    expect(shown()).toEqual({ dark: true, density: "compact" });
    expect(look.currentLook()).toEqual({ mode: "dark", density: "compact" });
  });

  it("keeps a good value beside one that isn't a choice", async () => {
    values.set("enzo-mode", "sepia");
    values.set("enzo-density", "comfortable");

    await open();

    expect(shown()).toEqual({ dark: true, density: "comfortable" });
  });

  it.each([
    { mode: "light", density: "comfortable", dark: false, before: "compact" },
    { mode: "dark", density: "compact", dark: true, before: "comfortable" },
  ])("uses a saved $mode and $density", async ({ mode, density, dark, before }) => {
    values.set("enzo-mode", mode);
    values.set("enzo-density", density);
    showFirst({ dark: !dark, density: before });

    await open();

    expect(shown()).toEqual({ dark, density });
  });

  it("happens before the app first renders", async () => {
    values.set("enzo-mode", "light");
    values.set("enzo-density", "comfortable");
    showFirst({ dark: true, density: "compact" });
    stubServer();
    const root = document.createElement("div");
    root.id = "root";
    document.body.append(root);
    const render = vi.fn(() => shown());
    vi.doMock("react-dom/client", () => ({ createRoot: () => ({ render }) }));
    vi.resetModules();

    try {
      await import("./main.tsx");
    } finally {
      vi.doUnmock("react-dom/client");
      root.remove();
    }

    expect(render).toHaveBeenCalledOnce();
    expect(render).toHaveReturnedWith({ dark: false, density: "comfortable" });
  });
});

describe("the device's mode", () => {
  it.each([
    { mode: "system", deviceDark: false, before: false, after: true },
    { mode: "system", deviceDark: true, before: true, after: false },
    { mode: "dark", deviceDark: false, before: true, after: true },
    { mode: "dark", deviceDark: true, before: true, after: true },
    { mode: "light", deviceDark: false, before: false, after: false },
    { mode: "light", deviceDark: true, before: false, after: false },
  ])("with $mode saved, device dark: $deviceDark", async ({ mode, deviceDark, before, after }) => {
    values.set("enzo-mode", mode);
    const device = stubDevice(deviceDark);
    showFirst({ dark: !before, density: "compact" });

    await open();
    expect(shown().dark).toBe(before);

    device.setDark(!deviceDark);
    expect(shown().dark).toBe(after);
  });
});

describe("saving", () => {
  it("applies a choice at once and keeps it for the next start", async () => {
    let device = stubDevice(false);
    let look = await open();

    for (const mode of ["light", "system", "dark"] as const) {
      const isDark = (deviceDark: boolean) => (mode === "system" ? deviceDark : mode === "dark");
      device.setDark(false);

      look.saveMode(mode);
      expect(shown().dark).toBe(isDark(false));
      expect(look.currentLook().mode).toBe(mode);
      expect(values.get("enzo-mode")).toBe(mode);

      device.setDark(true);
      expect(shown().dark).toBe(isDark(true));

      // A new stub, so that the page before this one no longer hears the device.
      device = stubDevice(true);
      showFirst({ dark: !isDark(true), density: "compact" });
      look = await open();
      expect(shown().dark).toBe(isDark(true));
      expect(look.currentLook().mode).toBe(mode);
    }

    for (const density of ["comfortable", "compact"] as const) {
      look.saveDensity(density);
      expect(shown().density).toBe(density);
      expect(look.currentLook().density).toBe(density);
      expect(values.get("enzo-density")).toBe(density);

      showFirst({ dark: true, density: "" });
      look = await open();
      expect(shown().density).toBe(density);
      expect(look.currentLook().density).toBe(density);
    }
  });

  it.each([
    {
      name: "writing a value throws",
      arrange: () => {
        storage.setItem = () => {
          throw new DOMException("Full", "QuotaExceededError");
        };
      },
    },
    { name: "the browser blocks storage", arrange: blockStorage },
  ])("still applies both choices when $name", async ({ arrange }) => {
    arrange();
    const look = await open();

    look.saveMode("light");
    look.saveDensity("comfortable");

    expect(shown()).toEqual({ dark: false, density: "comfortable" });
    expect(look.currentLook()).toEqual({ mode: "light", density: "comfortable" });
  });
});
