import { Clock, Lock, type LucideIcon } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import {
  FrozenMark,
  type FrozenMarkProps,
  FrozenRecord,
  FrozenRecordTitle,
} from "./FrozenRecord.tsx";

/** The words in some HTML, without its tags. */
const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

/** The shapes an icon draws, whatever size, stroke or class its `<svg>` has. */
function shapesOf(Icon: LucideIcon): string {
  const html = renderToStaticMarkup(<Icon />);
  return html.slice(html.indexOf(">"));
}

/** The classes of each part with this `data-slot`. */
function classesOf(html: string, slot: string): string[][] {
  const parts = html.matchAll(new RegExp(`data-slot="${slot}" class="([^"]*)"`, "g"));
  return [...parts].map((part) => part[1]?.split(" ") ?? []);
}

describe("FrozenMark", () => {
  const frozenAt = "Mon 11 Jan, 12:00";
  const freezesAt = "Mon 1 Feb, 12:00";

  it.each<{ props: FrozenMarkProps; text: string; icon: LucideIcon }>([
    { props: { frozenAt }, text: "Frozen Mon 11 Jan, 12:00", icon: Lock },
    { props: {}, text: "Not yet frozen", icon: Clock },
    { props: { freezesAt }, text: "Not yet frozen. Freezes Mon 1 Feb, 12:00", icon: Clock },
    { props: { frozenAt, freezesAt }, text: "Frozen Mon 11 Jan, 12:00", icon: Lock },
    { props: { frozenAt: "", freezesAt: "" }, text: "Not yet frozen", icon: Clock },
  ])("shows $props as an icon and “$text”", ({ props, text, icon }) => {
    const html = renderToStaticMarkup(<FrozenMark {...props} />);
    expect(textOf(html)).toBe(text);
    expect(html).toContain(shapesOf(icon));
    // A screen reader hears the words alone.
    expect(html.match(/aria-hidden="true"/g)).toHaveLength(1);
  });
});

describe("FrozenRecord", () => {
  it.each([
    {
      props: { frozenAt: "Mon 11 Jan, 12:00" },
      ground: "bg-surface-frozen",
      other: "bg-card",
      mark: "Frozen Mon 11 Jan, 12:00",
    },
    {
      props: { freezesAt: "Mon 1 Feb, 12:00" },
      ground: "bg-card",
      other: "bg-surface-frozen",
      mark: "Not yet frozen. Freezes Mon 1 Feb, 12:00",
    },
  ])("sits on $ground and says “$mark”", ({ props, ground, other, mark }) => {
    const html = renderToStaticMarkup(<FrozenRecord heading="31 of 38" {...props} />);
    expect(html).toMatch(/^<article /);
    const [box] = classesOf(html, "frozen-record");
    expect(box).toContain(ground);
    expect(box).not.toContain(other);
    expect(textOf(html)).toBe(`31 of 38${mark}`);
  });

  it("puts the mark to the right of the heading, and lets it wrap when the two don't fit", () => {
    const html = renderToStaticMarkup(<FrozenRecord heading={<strong>31 of 38</strong>} />);
    expect(html).toMatch(
      /data-slot="frozen-record-head"[^>]*><div data-slot="frozen-record-heading"[^>]*><strong>31 of 38<\/strong><\/div><span data-slot="frozen-mark"/,
    );
    expect(classesOf(html, "frozen-record-head")[0]).toEqual(
      expect.arrayContaining(["flex", "flex-wrap", "justify-between"]),
    );
  });

  it("gives each child a section under a hairline, and an empty child none", () => {
    const html = renderToStaticMarkup(
      <FrozenRecord heading="31 of 38">
        <p>Tasks by day</p>
        {false}
        {null}
        {""}
        <p>Slipped</p>
      </FrozenRecord>,
    );
    const sections = classesOf(html, "frozen-record-section");
    expect(sections).toHaveLength(2);
    for (const section of sections) expect(section).toContain("border-t");
    expect(html).toMatch(
      /<div data-slot="frozen-record-section"[^>]*><p>Tasks by day<\/p><\/div><div data-slot="frozen-record-section"[^>]*><p>Slipped<\/p><\/div><\/article>$/,
    );
  });
});

describe("FrozenRecordTitle", () => {
  it("is a heading of the second level, as large as the title of a fact list", () => {
    const html = renderToStaticMarkup(<FrozenRecordTitle>Tasks by day</FrozenRecordTitle>);
    expect(html).toMatch(/^<h2 .*>Tasks by day<\/h2>$/);
    expect(classesOf(html, "frozen-record-title")).toEqual([["text-lg", "font-semibold"]]);
  });
});
