import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");

/** Every value that theme.css gives this token. */
const valuesOf = (name: string) =>
  [...css.matchAll(new RegExp(`^\\s*--${name}:\\s*([^;]+);`, "gm"))].map(([, value]) => value);

it("makes room for the phone's tab bar: its tabs, and the home indicator below them", () => {
  expect(valuesOf("tabbar-height")).toEqual(["3.25rem"]);
  expect(valuesOf("tabbar-space")).toEqual([
    "calc(var(--tabbar-height) + env(safe-area-inset-bottom))",
  ]);
});

it.each(["top", "right", "bottom", "left"])("gives a script the phone's %s inset", (side) => {
  expect(valuesOf(`inset-${side}`)).toEqual([`env(safe-area-inset-${side})`]);
});
