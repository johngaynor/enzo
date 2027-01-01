import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LevelMeter } from "./LevelMeter.tsx";

/** The classes of every part with this `data-slot`, in order, each part's sorted. */
const classesOf = (html: string, slot: string) =>
  [...html.matchAll(new RegExp(`<[^>]*data-slot="${slot}"[^>]*>`, "g"))].map(([tag]) =>
    (tag.match(/class="([^"]*)"/)?.[1] ?? "").split(" ").sort(),
  );

describe("LevelMeter", () => {
  const filled = ["bg-mark", "h-3", "rounded-sm", "w-1"];
  const empty = ["bg-mark-muted", "h-3", "rounded-sm", "w-1"];

  it.each([
    { level: 1, marks: [filled, empty, empty, empty, empty] },
    { level: 2, marks: [filled, filled, empty, empty, empty] },
    { level: 3, marks: [filled, filled, filled, empty, empty] },
    { level: 4, marks: [filled, filled, filled, filled, empty] },
    { level: 5, marks: [filled, filled, filled, filled, filled] },
  ])("fills the first $level of five marks in ink, with no other colour", ({ level, marks }) => {
    const html = renderToStaticMarkup(<LevelMeter label="Stress" level={level} />);

    expect(classesOf(html, "level-meter-mark")).toEqual(marks);
    expect(classesOf(html, "level-meter")).toEqual([["gap-0.5", "inline-flex", "shrink-0"]]);
    expect(html).not.toContain("style=");
  });

  it("is heard as one image with its label and level, and nothing of the marks", () => {
    const html = renderToStaticMarkup(<LevelMeter label="Stress" level={3} />);

    expect(html).toMatch(/^<span[^>]*data-slot="level-meter"[^>]*>/);
    expect(html.match(/^<[^>]*>/)?.[0]).toContain('role="img" aria-label="Stress 3 of 5"');
    expect(html.match(/ (role|aria-[a-z]+)=/g)).toEqual([" role=", " aria-label="]);
    expect(html.replace(/<[^>]*>/g, "")).toBe("");
  });
});
