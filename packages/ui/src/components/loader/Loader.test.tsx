import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Loader } from "./Loader.tsx";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

/** What is inside the first block that starts with `opening {` in `text`, other blocks included. */
function block(text: string, opening: string): string {
  const start = text.indexOf(`${opening} {`);
  if (start === -1) return "";
  const from = text.indexOf("{", start) + 1;
  let depth = 1;
  let to = from;
  while (depth > 0 && to < text.length) {
    if (text[to] === "{") depth += 1;
    if (text[to] === "}") depth -= 1;
    to += 1;
  }
  return text.slice(from, to - 1);
}

describe("Loader", () => {
  it("draws eleven ticks and nothing else, as a wait with a name and no value", () => {
    const html = renderToStaticMarkup(<Loader label="Loading today" />);
    const ticks = (html.match(/<line[^>]*>/g) ?? []).map((tick) => ({
      from: [tick.match(/ x1="([^"]*)"/)?.[1], tick.match(/ y1="([^"]*)"/)?.[1]],
      to: [tick.match(/ x2="([^"]*)"/)?.[1], tick.match(/ y2="([^"]*)"/)?.[1]],
      turn: tick.match(/ transform="([^"]*)"/)?.[1],
    }));
    expect(ticks).toEqual(
      [-135, -108, -81, -54, -27, 0, 27, 54, 81, 108, 135].map((angle) => ({
        from: ["24", "12"],
        to: ["24", "6.6"],
        turn: `rotate(${angle} 24 24)`,
      })),
    );
    expect(html).not.toContain("<circle");
    expect(html).not.toContain("<polygon");

    const root = html.match(/^<svg[^>]*>/)?.[0];
    // styles.css finds the ticks by this, to colour and move them.
    expect(root).toContain('data-slot="loader"');
    expect(root).toContain('viewBox="0 0 48 48"');
    expect(root).toContain('role="progressbar"');
    expect(root).toContain('aria-label="Loading today"');
    expect(html).not.toContain("aria-valuenow");
  });

  it.each([
    { size: "small", sizeClass: "size-4" },
    { size: "default", sizeClass: "size-6" },
    { size: "large", sizeClass: "size-12" },
    { size: undefined, sizeClass: "size-6" },
  ] as const)("is $sizeClass when its size is $size", ({ size, sizeClass }) => {
    const html = renderToStaticMarkup(<Loader label="Loading today" size={size} />);
    const classes = html.match(/^<svg[^>]* class="([^"]*)"/)?.[1]?.split(" ") ?? [];
    expect(classes.filter((name) => name.startsWith("size-"))).toEqual([sizeClass]);
  });

  it("loops every 1.6 seconds, and stands still under reduced motion", () => {
    const ticks = '[data-slot="loader"] line';
    expect(block(css, ticks)).toContain("animation: loader-run 1.6s linear infinite;");
    expect(block(css, "@keyframes loader-run")).toContain("stroke: var(--foreground);");

    const reduced = block(css, "@media (prefers-reduced-motion: reduce)");
    expect(block(reduced, ticks)).toContain("animation: none;");
  });
});
