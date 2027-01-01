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

  it("shows the mark above the sentence when one is given", () => {
    const html = renderToStaticMarkup(<EmptyState mark={<svg />}>Loading…</EmptyState>);
    expect(html).toContain("flex-col");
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
