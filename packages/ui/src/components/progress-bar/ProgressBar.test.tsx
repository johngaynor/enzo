import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ProgressBar } from "./ProgressBar.tsx";

/** The opening tag of the part with this `data-slot`, and the text right after it. */
function part(html: string, slot: string) {
  const [, tag = "", text = ""] =
    html.match(new RegExp(`(<[^>]*data-slot="${slot}"[^>]*>)([^<]*)`)) ?? [];
  return { tag, text };
}

describe("ProgressBar", () => {
  it.each([
    { done: 0, total: 3, width: "0%", count: "0 of 3" },
    { done: 2, total: 5, width: "40%", count: "2 of 5" },
    { done: 5, total: 5, width: "100%", count: "5 of 5" },
    { done: 0, total: 0, width: "0%", count: "0 of 0" },
    { done: 7, total: 5, width: "100%", count: "7 of 5" },
  ])("shows $count as a bar $width full, and says it", ({ done, total, width, count }) => {
    const html = renderToStaticMarkup(
      <ProgressBar done={done} total={total} label="Deliverables finished" />,
    );
    expect(part(html, "progress-bar-indicator").tag).toMatch(new RegExp(`[";]width:${width}[";]`));
    expect(part(html, "progress-bar-count").text).toBe(count);

    const root = part(html, "progress-bar").tag;
    expect(root).toContain('role="progressbar"');
    expect(root).toContain('aria-label="Deliverables finished"');
    expect(root).toContain(`aria-valuetext="${count}"`);
    expect(html).not.toContain("NaN");
  });

  it("shows its count at the working size in the normal colour, whatever text it sits in", () => {
    const html = renderToStaticMarkup(
      <ProgressBar done={2} total={5} label="Deliverables finished" />,
    );
    expect(part(html, "progress-bar-count").tag).toContain("text-ui font-medium text-foreground");
  });
});
