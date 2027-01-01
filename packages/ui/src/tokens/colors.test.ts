import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { colorTokens } from "./colors.ts";

const css = readFileSync(new URL("./theme.css", import.meta.url), "utf8");

/** The custom properties declared inside the first block that starts with `selector {`. */
function declared(selector: string): string[] {
  const start = css.indexOf(`${selector} {`);
  const block = css.slice(start, css.indexOf("\n}", start));
  return [...block.matchAll(/^\s*--([a-z0-9-]+):/gm)].map((m) => m[1] ?? "");
}

describe("colour tokens", () => {
  const names = colorTokens.flatMap((group) => group.names);

  it("gives every colour a light and a dark value", () => {
    for (const name of names) {
      expect(declared(":root"), `${name} in :root`).toContain(name);
      expect(declared(".dark"), `${name} in .dark`).toContain(name);
    }
  });

  it("maps every colour to a Tailwind utility", () => {
    const mapped = declared("@theme inline");
    for (const name of names) {
      expect(mapped, name).toContain(`color-${name}`);
    }
  });

  it("lists every colour that theme.css maps", () => {
    const mapped = declared("@theme inline")
      .filter((name) => name.startsWith("color-"))
      .map((name) => name.slice("color-".length));
    expect([...names].sort()).toEqual(mapped.sort());
  });
});
