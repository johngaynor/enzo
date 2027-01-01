import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Table, type TableProps, TextWithSlip } from "./Table.tsx";

const render = (props: Partial<TableProps> = {}) =>
  renderToStaticMarkup(
    <Table
      label="Goals and how they stand"
      columns={["Goal", "Progress", "Pace"]}
      rows={[
        { id: 5, cells: ["Run a half marathon", "2/5", <b key="pace">On pace</b>] },
        { id: 6, cells: ["Plant the garden", "–", "–"] },
      ]}
      empty="– No goals"
      {...props}
    />,
  );

/** The classes of every element with this tag, in order. */
const classesOf = (html: string, tag: string) =>
  [...html.matchAll(new RegExp(`<${tag}(?: [^>]*?)? class="([^"]*)"`, "g"))].map(
    ([, classes = ""]) => classes.split(" "),
  );

describe("Table", () => {
  it("has a heading for each column, and heads each row with its first cell", () => {
    const html = render();
    expect(html.match(/<table.*<\/table>/)?.[0].replace(/ class="[^"]*"/g, "")).toBe(
      "<table>" +
        '<thead><tr><th scope="col">Goal</th><th scope="col">Progress</th>' +
        '<th scope="col">Pace</th></tr></thead>' +
        '<tbody><tr><th scope="row">Run a half marathon</th><td>2/5</td>' +
        "<td><b>On pace</b></td></tr>" +
        '<tr><th scope="row">Plant the garden</th><td>–</td><td>–</td></tr></tbody>' +
        "</table>",
    );
  });

  it("scrolls inside a labelled region that the keyboard reaches, and never widens the page", () => {
    const html = render();
    const [region = ""] = html.match(/<section[^>]*>(?=<table)/) ?? [];
    expect(region).toContain('aria-label="Goals and how they stand"');
    expect(region).toContain('tabindex="0"');
    expect(classesOf(region, "section")[0]).toEqual(
      expect.arrayContaining([
        "overflow-x-auto",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
        "focus-visible:ring-offset-2",
        "focus-visible:ring-offset-background",
      ]),
    );
    expect(classesOf(html, "div")[0]).toContain("min-w-0");
  });

  it("wraps the first column alone, which is at least 168px wide", () => {
    const html = render();
    const [goal, progress, pace, ...names] = classesOf(html, "th");
    for (const first of [goal, ...names]) {
      expect(first).toContain("min-w-42");
    }
    expect(names).toHaveLength(2);
    for (const name of names) {
      expect(name).toContain("wrap-anywhere");
      expect(name).not.toContain("whitespace-nowrap");
    }
    const others = [progress, pace, ...classesOf(html, "td")];
    expect(others).toHaveLength(6);
    for (const other of others) {
      expect(other).toContain("whitespace-nowrap");
    }
  });

  it("ends a cell's text with its slip in the normal text colour", () => {
    const moved = <TextWithSlip key="pace" text="Target date 14 Mar to 28 Mar" slip="+14 days" />;
    const html = render({ rows: [{ id: 5, cells: ["Run a half marathon", "1/5", moved] }] });
    const [, slip = ""] =
      html.match(
        /<td [^>]*>Target date 14 Mar to 28 Mar <span class="([^"]*)">\+14 days<\/span><\/td>/,
      ) ?? [];
    expect(slip.split(" ").sort()).toEqual(["font-medium", "text-foreground", "whitespace-nowrap"]);
  });

  it("has a muted sentence in place of the region when there are no rows", () => {
    expect(render({ rows: [] })).toMatch(
      /^<p [^>]*class="[^"]*text-muted-foreground[^"]*">– No goals<\/p>$/,
    );
  });
});
