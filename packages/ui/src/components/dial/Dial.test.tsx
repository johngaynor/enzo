import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { block } from "../../lib/cssBlock.ts";
import { Dial } from "./Dial.tsx";

const css = readFileSync(new URL("../../styles.css", import.meta.url), "utf8");

const rootOf = (html: string) => html.match(/^<svg[^>]*>/)?.[0] ?? "";
const ticksOf = (html: string) => html.match(/<line[^>]*>/g) ?? [];

describe("Dial", () => {
  it("draws eleven quiet ticks round one core at rest, and is an image named Enzo", () => {
    const html = renderToStaticMarkup(<Dial />);
    const ticks = ticksOf(html);
    expect(ticks.map((tick) => tick.match(/ transform="([^"]*)"/)?.[1])).toEqual(
      [-135, -108, -81, -54, -27, 0, 27, 54, 81, 108, 135].map((angle) => `rotate(${angle} 24 24)`),
    );
    for (const tick of ticks) {
      expect(tick).toContain(' y2="6.6"');
    }
    expect(html.match(/<circle[^>]*>/g)).toEqual(['<circle cx="24" cy="24" r="4.2">']);

    const root = rootOf(html);
    // styles.css finds the parts by this, to colour and move them.
    expect(root).toContain('data-slot="dial"');
    expect(root).toContain('viewBox="0 0 48 48"');
    expect(root).toContain('role="img"');
    expect(root).toContain('aria-label="Enzo"');
    expect(root).not.toContain("aria-hidden");
  });

  it("can be hidden from a screen reader", () => {
    expect(rootOf(renderToStaticMarkup(<Dial aria-hidden="true" />))).toContain(
      'aria-hidden="true"',
    );
  });

  it.each([
    { className: undefined, sizeClass: "size-6" },
    { className: "size-12", sizeClass: "size-12" },
  ])("is $sizeClass when its className is $className", ({ className, sizeClass }) => {
    const root = rootOf(renderToStaticMarkup(<Dial className={className} />));
    const classes = root.match(/ class="([^"]*)"/)?.[1]?.split(" ") ?? [];
    expect(classes.filter((name) => name.startsWith("size-"))).toEqual([sizeClass]);
  });

  it.each([
    { startup: true, needles: 1 },
    { startup: false, needles: 0 },
    { startup: undefined, needles: 0 },
  ])("is marked and has a needle only for the startup: $startup", ({ startup, needles }) => {
    const html = renderToStaticMarkup(<Dial startup={startup} />);
    expect(rootOf(html).includes("data-startup")).toBe(startup === true);
    expect(html.match(/<polygon points="20\.8,24 27\.2,24 24,12\.5"/g) ?? []).toHaveLength(needles);
    expect(ticksOf(html)).toHaveLength(11);
  });

  it("revs once in 3.57 seconds, and not under reduced motion", () => {
    // The Loader's rules come first, with a reduced-motion block of their own.
    const dialCss = css.slice(css.indexOf("@keyframes dial-tick-1 {"));
    const parts = '[data-slot="dial"][data-startup] :is(line, polygon, circle)';
    // No count, so it plays once.
    expect(block(dialCss, parts).trim()).toBe("animation: var(--dial-run) 3.57s linear both;");

    const runs = [
      ...Array.from({ length: 11 }, (_, index) => ({
        part: `line:nth-child(${index + 1})`,
        run: `dial-tick-${index + 1}`,
      })),
      { part: "polygon", run: "dial-needle" },
      { part: "circle", run: "dial-core" },
    ];
    for (const { part, run } of runs) {
      expect(block(dialCss, `[data-slot="dial"] ${part}`), part).toContain(`--dial-run: ${run};`);
      expect(block(dialCss, `@keyframes ${run}`), run).toContain("100%");
    }

    const reduced = block(dialCss, "@media (prefers-reduced-motion: reduce)");
    expect(block(reduced, parts).trim()).toBe("animation: none;");
    // The needle is still drawn then, so what hides it can't be the animation.
    expect(block(dialCss, '[data-slot="dial"] polygon')).toContain("scale(0)");
  });
});
