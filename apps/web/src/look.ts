/**
 * How Enzo looks on this device: its mode and its density. Both are saved in
 * this browser alone, so one device can differ from another.
 */
const modes = ["system", "dark", "light"] as const;
const densities = ["compact", "comfortable"] as const;

/** `system` follows the device. */
export type Mode = (typeof modes)[number];
export type Density = (typeof densities)[number];

const MODE_KEY = "enzo-mode";
const DENSITY_KEY = "enzo-density";
const DEVICE_IS_DARK = "(prefers-color-scheme: dark)";

// The choice in use. Storage only holds a copy for the next start, so a choice
// that can't be written still applies until the page closes.
let mode: Mode = "dark";
let density: Density = "compact";

/** Applies what this device has saved. Call it once, before the app renders. */
export function startLook() {
  mode = read(MODE_KEY, modes) ?? mode;
  density = read(DENSITY_KEY, densities) ?? density;
  apply();
  window.matchMedia(DEVICE_IS_DARK).addEventListener("change", apply);
}

/** The choice as it was made, so `system` stays `system`. */
export function currentLook(): { mode: Mode; density: Density } {
  return { mode, density };
}

export function saveMode(next: Mode) {
  mode = next;
  apply();
  write(MODE_KEY, next);
}

export function saveDensity(next: Density) {
  density = next;
  apply();
  write(DENSITY_KEY, next);
}

function apply() {
  const dark = mode === "system" ? window.matchMedia(DEVICE_IS_DARK).matches : mode === "dark";
  document.documentElement.classList.toggle("dark", dark);
  document.documentElement.dataset.density = density;
}

// A browser that blocks site data throws on `localStorage` itself, so even
// naming it belongs inside the try.

function read<Choice extends string>(key: string, choices: readonly Choice[]): Choice | undefined {
  try {
    const saved = window.localStorage.getItem(key);
    return choices.find((choice) => choice === saved);
  } catch {
    return undefined;
  }
}

function write(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // The choice is already applied. It just won't be there at the next start.
  }
}
