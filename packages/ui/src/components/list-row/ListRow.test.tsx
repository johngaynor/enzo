import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { titleLink } from "../../lib/titleLink.ts";
import { List, ListRow, ListRowValue } from "./ListRow.tsx";

/** The class of the part with this `data-slot`, or undefined when the part isn't there. */
function classOf(html: string, slot: string) {
  return html.match(new RegExp(`data-slot="${slot}" class="([^"]*)"`))?.[1];
}

describe("List", () => {
  it("has a hairline above its first row, but not as the first thing in a card", () => {
    const html = renderToStaticMarkup(
      <List>
        <ListRow title="Run 6 miles" />
      </List>,
    );
    // React escapes the > and the & of the class name.
    const classes = classOf(html, "list")?.replaceAll("&gt;", ">").replaceAll("&amp;", "&");
    expect(classes?.split(" ")).toEqual(
      expect.arrayContaining(["border-t", "[[data-slot=card]>&:first-child]:border-t-0"]),
    );
  });
});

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

  it("drops what only a wide window shows on the phone, and puts it before the rest", () => {
    const html = renderToStaticMarkup(
      <ListRow title="Renew the passport" afterWide={<i>plan</i>} after={<i>menu</i>} />,
    );
    const classes = classOf(html, "list-row-after-wide")?.split(" ");
    expect(classes).toEqual(expect.arrayContaining(["hidden", "md:flex"]));
    expect(classes).not.toContain("flex");
    expect(html.replace(/<[^>]*>/g, "|").match(/[^|]+/g)).toEqual([
      "Renew the passport",
      "plan",
      "menu",
    ]);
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
    { current: true, marked: true },
    { current: undefined, marked: false },
  ])("has a rounded ground when current is $current: $marked", ({ current, marked }) => {
    const html = renderToStaticMarkup(<ListRow title="What is left?" current={current} />);
    const classes = classOf(html, "list-row")?.split(" ");
    expect(classes?.includes("before:bg-sidebar-accent")).toBe(marked);
    expect(classes?.includes("before:rounded-lg")).toBe(marked);
    // The row itself has the hairline, which would bend with it.
    expect(classes).not.toContain("rounded-lg");
  });

  it("cuts a long title on one line, also in a link, whose focus ring stays whole", () => {
    const html = renderToStaticMarkup(<ListRow title={<a href="#3">What is left?</a>} oneLine />);
    const title = classOf(html, "list-row-title")?.replaceAll("&amp;", "&").split(" ");
    expect(title).toEqual(
      expect.arrayContaining([
        "truncate",
        "has-[a]:overflow-visible",
        "[&_a]:block",
        "[&_a]:truncate",
        "[&_a]:focus-visible:ring-2",
        "pointer-coarse:[&_a]:leading-11",
      ]),
    );
    // Text in a flex box gets no ellipsis.
    expect(title).not.toContain("pointer-coarse:[&_a]:inline-flex");
    expect(title).not.toContain("wrap-anywhere");
  });

  it.each([
    { finished: false, look: "font-medium text-foreground" },
    { finished: true, look: "font-normal text-muted-foreground" },
  ])("shows the title as $look when finished is $finished", ({ finished, look }) => {
    const html = renderToStaticMarkup(<ListRow title="Run 6 miles" finished={finished} />);
    // React escapes the & of the link's class names.
    expect(classOf(html, "list-row-title")?.replaceAll("&amp;", "&")).toBe(
      `text-ui wrap-anywhere ${titleLink} ${look}`,
    );
  });

  it("gives a link in its title an underline, the focus ring and a finger's target", () => {
    const html = renderToStaticMarkup(<ListRow title={<a href="#goal">Run 6 miles</a>} />);
    const title = classOf(html, "list-row-title")?.replaceAll("&amp;", "&").split(" ");
    expect(title).toEqual(
      expect.arrayContaining([
        "[&_a]:hover:underline",
        "[&_a]:focus-visible:ring-2",
        "[&_a]:focus-visible:ring-ring",
        // A minimum height does nothing on an inline link, so the display is part of it.
        "pointer-coarse:[&_a]:inline-flex",
        "pointer-coarse:[&_a]:min-h-11",
      ]),
    );
  });
});

describe("ListRowValue", () => {
  it("keeps its figure on one line, at the right of a least width, so that those of several rows line up", () => {
    const html = renderToStaticMarkup(<ListRowValue>3h 35m</ListRowValue>);
    expect(html.replace(/<[^>]*>/g, "")).toBe("3h 35m");
    expect(classOf(html, "list-row-value")?.split(" ")).toEqual(
      expect.arrayContaining(["min-w-18", "text-right", "font-medium", "whitespace-nowrap"]),
    );
  });
});
