import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { List } from "../list-row/ListRow.tsx";
import { Menu } from "../menu/Menu.tsx";
import { LevelRow, type LevelRowProps } from "./LevelRow.tsx";

const menu = (
  <Menu
    label="Open the menu for the check-in at 14:20"
    items={[{ label: "Delete check-in", destructive: true, onSelect: () => {} }]}
  />
);

const render = (props: Partial<LevelRowProps> = {}) =>
  renderToStaticMarkup(
    <List>
      <LevelRow time="14:20" label="Stress" level={3} {...props} />
    </List>,
  );

/** The classes of the part with this `data-slot`, sorted, or undefined when it isn't there. */
function classesOf(html: string, slot: string) {
  const tag = html.match(new RegExp(`<[^>]*data-slot="${slot}"[^>]*>`))?.[0];
  return tag
    ?.match(/class="([^"]*)"/)?.[1]
    ?.split(" ")
    .sort();
}

/** The row and its parts, by their `data-slot`, in the order they stand. */
const partsOf = (html: string) =>
  [...html.matchAll(/data-slot="(level-row[a-z-]*|level-meter|menu)"/g)].map(([, slot]) => slot);

describe("LevelRow", () => {
  it("shows the time, the meter, the number, each line and the menu, in that order", () => {
    const lines = ["Adding: Work", "Relieving: Training", "Short walk after lunch."];
    const html = render({ lines, after: menu });

    expect(partsOf(html)).toEqual([
      "level-row",
      "level-row-time",
      "level-meter",
      "level-row-number",
      "level-row-lines",
      "level-row-after",
      "menu",
    ]);
    expect(html.replace(/<[^>]*>/g, "|").match(/[^|]+/g)).toEqual(["14:20", "3", ...lines]);

    const shown = [...html.matchAll(/<p class="([^"]*)">([^<]*)<\/p>/g)];
    expect(shown.map(([, , text]) => text)).toEqual(lines);
    for (const [, look = ""] of shown) {
      expect(look.split(" ").sort()).toEqual(["text-muted-foreground", "text-xs", "wrap-anywhere"]);
    }
  });

  it("gives the lines what is left of the width, and the other parts keep theirs", () => {
    const html = render({ lines: ["Adding: Work"], after: menu });

    expect(classesOf(html, "level-row-time")).toEqual([
      "font-mono",
      "shrink-0",
      "text-muted-foreground",
      "text-xs",
      "w-11",
    ]);
    expect(classesOf(html, "level-row-lines")).toEqual(
      expect.arrayContaining(["min-w-0", "flex-1"]),
    );
    expect(classesOf(html, "level-row-after")).toContain("shrink-0");
  });

  it.each([
    { what: "lines", props: { after: menu }, missing: "level-row-lines" },
    {
      what: "lines, in an empty list",
      props: { lines: [], after: menu },
      missing: "level-row-lines",
    },
    { what: "a menu", props: { lines: ["Adding: Work"] }, missing: "level-row-after" },
  ])("leaves no empty part, and so no gap, without $what", ({ props, missing }) => {
    const html = render(props);

    expect(partsOf(html)).toContain("level-row-number");
    expect(partsOf(html)).not.toContain(missing);
    if (props.after) {
      // With no lines to push it there, the menu still stands at the right edge.
      expect(classesOf(html, "level-row-after")).toContain("ml-auto");
    }
  });

  it.each([1, 2, 3, 4, 5])(
    "shows the number %i beside its meter with no colour of its own, and only the meter is heard",
    (level) => {
      const html = render({ level });

      expect(html).toContain(`aria-label="Stress ${level} of 5"`);
      expect(html).toMatch(
        new RegExp(`<span data-slot="level-row-number" aria-hidden="true"[^>]*>${level}</span>`),
      );
      expect(classesOf(html, "level-row-number")).toEqual(["font-medium", "shrink-0", "text-ui"]);
    },
  );

  it("has its examples in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "LevelRow")?.examples ?? [];
    const shown = examples.map(({ label, render }) => ({
      label,
      rows: renderToStaticMarkup(render())
        .split("<li ")
        .slice(1)
        .map((row) => ({
          level: Number(row.match(/aria-label="Stress (\d) of 5"/)?.[1]),
          lines: row.split("</p>").length - 1,
          menu: row.includes('data-slot="menu"'),
        })),
    }));
    const day = [
      { level: 5, lines: 0 },
      { level: 3, lines: 3 },
      { level: 4, lines: 2 },
      { level: 2, lines: 1 },
      { level: 1, lines: 0 },
    ];
    expect(shown).toEqual([
      { label: "With a menu", rows: day.map((row) => ({ ...row, menu: true })) },
      { label: "Without a menu", rows: day.map((row) => ({ ...row, menu: false })) },
      {
        label: "Long line",
        rows: [
          { level: 4, lines: 2, menu: true },
          { level: 2, lines: 1, menu: true },
        ],
      },
    ]);
  });
});
