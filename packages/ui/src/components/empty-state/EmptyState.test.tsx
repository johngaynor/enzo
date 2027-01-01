import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { EmptyState } from "./EmptyState.tsx";

describe("EmptyState", () => {
  it("shows its sentence in the middle, with nothing below it", () => {
    const html = renderToStaticMarkup(<EmptyState>No tasks planned for today.</EmptyState>);
    expect(html).toMatch(/^<div[^>]*><p>No tasks planned for today\.<\/p><\/div>$/);
    expect(html).toContain("items-center");
    expect(html).toContain("text-center");
  });

  it("shows the mark above the sentence when one is given, with more space around them", () => {
    const html = renderToStaticMarkup(<EmptyState mark={<svg />}>Loading…</EmptyState>);
    const classes = html.match(/^<div[^>]* class="([^"]*)"/)?.[1]?.split(" ") ?? [];
    expect(classes).toEqual(expect.arrayContaining(["flex-col", "gap-3", "py-16"]));
    expect(classes).not.toContain("gap-2");
    expect(classes).not.toContain("py-12");
    expect(html).toMatch(/^<div[^>]*><svg><\/svg><p>Loading…<\/p><\/div>$/);
  });

  it("shows the action below the sentence when one is given", () => {
    const html = renderToStaticMarkup(
      <EmptyState action={<a href="#goals">Open goals</a>}>No tasks planned for today.</EmptyState>,
    );
    expect(html).toContain("flex-col");
    expect(html).toContain('No tasks planned for today.</p><a href="#goals">Open goals</a></div>');
  });
});
