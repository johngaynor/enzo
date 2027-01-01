import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ListRow } from "./ListRow.tsx";

/** The class of the part with this `data-slot`, or undefined when the part isn't there. */
function classOf(html: string, slot: string) {
  return html.match(new RegExp(`data-slot="${slot}" class="([^"]*)"`))?.[1];
}

describe("ListRow", () => {
  it("shows what comes before, the title, its muted detail and what comes after, in that order", () => {
    const html = renderToStaticMarkup(
      <ListRow
        title="Run 6 miles"
        detail="Complete a 10-mile run"
        before={<i>handle</i>}
        after={<i>menu</i>}
      />,
    );
    expect(html.replace(/<[^>]*>/g, "|").match(/[^|]+/g)).toEqual([
      "handle",
      "Run 6 miles",
      "Complete a 10-mile run",
      "menu",
    ]);
    expect(classOf(html, "list-row-detail")).toBe("text-xs text-muted-foreground");
  });

  it("leaves no empty part, and so no gap, for what isn't given", () => {
    const html = renderToStaticMarkup(<ListRow title="Renew the passport" />);
    expect(html).toContain("Renew the passport");
    expect(html).not.toContain("list-row-before");
    expect(html).not.toContain("list-row-detail");
    expect(html).not.toContain("list-row-after");
  });

  it("wraps a long title and keeps the parts beside it whole", () => {
    const html = renderToStaticMarkup(
      <ListRow title="Renew the passport" before={<i>handle</i>} after={<i>menu</i>} />,
    );
    expect(classOf(html, "list-row-main")?.split(" ")).toEqual(
      expect.arrayContaining(["min-w-0", "flex-1"]),
    );
    expect(classOf(html, "list-row-title")?.split(" ")).toContain("wrap-anywhere");
    expect(classOf(html, "list-row-before")?.split(" ")).toContain("shrink-0");
    expect(classOf(html, "list-row-after")?.split(" ")).toContain("shrink-0");
  });

  it.each([
    { finished: false, look: "text-ui wrap-anywhere font-medium text-foreground" },
    { finished: true, look: "text-ui wrap-anywhere font-normal text-muted-foreground" },
  ])("shows the title as $look when finished is $finished", ({ finished, look }) => {
    const html = renderToStaticMarkup(<ListRow title="Run 6 miles" finished={finished} />);
    expect(classOf(html, "list-row-title")).toBe(look);
  });
});
