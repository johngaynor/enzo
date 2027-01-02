import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { LineChart, type LineChartPeriod } from "./LineChart.tsx";

/** From 0 at the foot of the plot to 100 at its top. */
const scale = [
  { value: 0, label: "0k" },
  { value: 50, label: "50k" },
  { value: 100, label: "100k" },
];

/**
 * A period for each amount, named P1, P2 and so on, with the target at the same
 * place. `null` is a period with no amount, or with no target.
 */
const periodsOf = (
  amounts: (number | null)[],
  targets: (number | null)[] = [],
): LineChartPeriod[] =>
  amounts.map((amount, index) => {
    const label = `P${index + 1}`;
    const target = targets[index] ?? null;
    const period = amount === null ? { label } : { label, amount, text: `$${amount}` };
    return target === null ? period : { ...period, target, targetText: `$${target}` };
  });

const render = (
  amounts: (number | null)[],
  targets?: (number | null)[],
  latestLabel?: string | undefined,
) =>
  renderToStaticMarkup(
    <LineChart
      label="Net worth"
      periods={periodsOf(amounts, targets)}
      scale={scale}
      latestLabel={latestLabel}
    />,
  );

/** Every part with this `data-slot`: its classes, its attributes and the text right after its tag. */
const partsOf = (html: string, slot: string) =>
  [...html.matchAll(new RegExp(`<[^>]*data-slot="line-chart${slot}"[^>]*>([^<]*)`, "g"))].map(
    ([tag, text]) => {
      const attribute = (name: string) => tag.match(new RegExp(` ${name}="([^"]*)"`))?.[1];
      return { text, attribute, classes: attribute("class")?.split(" ") ?? [] };
    },
  );

const stylesOf = (html: string, slot: string) =>
  partsOf(html, slot).map((part) => part.attribute("style"));

describe("LineChart", () => {
  it.each([
    {
      what: "a full row",
      amounts: [0, 50, 100],
      lines: ["0,100 50,50 100,0"],
      dots: [],
      last: ["left:100%;top:0%"],
    },
    {
      what: "a gap in the middle",
      amounts: [0, 50, null, 50, 100],
      lines: ["0,100 25,50", "75,50 100,0"],
      dots: [],
      last: ["left:100%;top:0%"],
    },
    {
      what: "a lone amount between two gaps",
      amounts: [50, 50, null, 25, null, null, null, 100, 100],
      lines: ["0,50 12.5,50", "87.5,0 100,0"],
      dots: ["left:37.5%;top:75%"],
      last: ["left:100%;top:0%"],
    },
    {
      what: "a lone first amount",
      amounts: [25, null, 50, 100, 75],
      lines: ["50,50 75,0 100,25"],
      dots: ["left:0%;top:75%"],
      last: ["left:100%;top:25%"],
    },
    {
      what: "a lone last amount",
      amounts: [50, 100, null, null, 25],
      lines: ["0,50 25,0"],
      dots: [],
      last: ["left:100%;top:75%"],
    },
    {
      what: "no amount yet for the last periods",
      amounts: [0, 50, 75, null, null],
      lines: ["0,100 25,50 50,25"],
      dots: [],
      last: ["left:50%;top:25%"],
    },
    {
      what: "a single period",
      amounts: [75],
      lines: [],
      dots: [],
      last: ["left:50%;top:25%"],
    },
    {
      what: "an amount of 0",
      amounts: [50, 0, 50],
      lines: ["0,50 50,100 100,50"],
      dots: [],
      last: ["left:100%;top:50%"],
    },
    { what: "no amounts at all", amounts: [null, null, null], lines: [], dots: [], last: [] },
  ])("draws $what", ({ amounts, lines, dots, last }) => {
    const html = render(amounts);
    const drawn = partsOf(html, "-line");

    expect(drawn.map((line) => line.attribute("points"))).toEqual(lines);
    for (const line of drawn) {
      expect(line.classes).toEqual(expect.arrayContaining(["fill-none", "stroke-mark"]));
      expect(line.attribute("vector-effect")).toBe("non-scaling-stroke");
    }

    expect(stylesOf(html, "-dot")).toEqual(dots);
    for (const dot of partsOf(html, "-dot")) {
      expect(dot.classes).toEqual(expect.arrayContaining(["size-1", "bg-mark", "rounded-full"]));
    }

    expect(stylesOf(html, "-last")).toEqual(last);
    for (const dot of partsOf(html, "-last")) {
      expect(dot.classes).toEqual(expect.arrayContaining(["size-2", "bg-needle", "rounded-full"]));
    }
    expect(html.match(/needle|brand|destructive/g) ?? []).toHaveLength(last.length);

    expect(partsOf(html, "-scale-line")).toHaveLength(scale.length);
    expect(html).not.toContain("NaN");
  });

  it.each([
    {
      what: "amounts over and under it",
      amounts: [25, 50, 50],
      targets: [0, 50, 100],
      targetLines: ["0,100 50,50 100,0"],
      targetDots: [],
      lines: ["0,75 50,50 100,50"],
      last: ["left:100%;top:50%"],
    },
    {
      what: "a gap in it",
      amounts: [50, 50, 50, 50, 50],
      targets: [0, 50, null, 50, 100],
      targetLines: ["0,100 25,50", "75,50 100,0"],
      targetDots: [],
      lines: ["0,50 25,50 50,50 75,50 100,50"],
      last: ["left:100%;top:50%"],
    },
    {
      what: "a lone target between two gaps, under a lone amount",
      amounts: [null, null, 25, null, 50],
      targets: [50, null, 25, null, 75],
      targetLines: [],
      targetDots: ["left:0%;top:50%", "left:50%;top:75%", "left:100%;top:25%"],
      lines: [],
      last: ["left:100%;top:50%"],
    },
    {
      what: "targets that run on after the last amount",
      amounts: [25, 50, null, null, null],
      targets: [0, 25, 50, 75, 100],
      targetLines: ["0,100 25,75 50,50 75,25 100,0"],
      targetDots: [],
      lines: ["0,75 25,50"],
      last: ["left:25%;top:50%"],
    },
    {
      what: "no amounts at all",
      amounts: [null, null, null],
      targets: [0, 50, 100],
      targetLines: ["0,100 50,50 100,0"],
      targetDots: [],
      lines: [],
      last: [],
    },
    {
      what: "targets above and below the scale",
      amounts: [50, 50, 50],
      targets: [-100, 50, 300],
      targetLines: ["0,100 50,62.5 100,0"],
      targetDots: [],
      lines: ["0,62.5 50,62.5 100,62.5"],
      last: ["left:100%;top:62.5%"],
    },
  ])("draws a dashed target line under the ink, with $what", (row) => {
    const html = render(row.amounts, row.targets);
    const drawn = partsOf(html, "-target-line");

    // The looks are whole and the same in every row, so none says over or under.
    expect(drawn.map((line) => line.attribute("points"))).toEqual(row.targetLines);
    for (const line of drawn) {
      expect(line.classes).toEqual(["fill-none", "stroke-tick"]);
      expect(line.attribute("stroke-dasharray")).toBe("4 4");
      expect(line.attribute("vector-effect")).toBe("non-scaling-stroke");
    }
    expect(stylesOf(html, "-target-dot")).toEqual(row.targetDots);
    for (const dot of partsOf(html, "-target-dot")) {
      expect(dot.classes).toEqual([
        "absolute",
        "-translate-x-1/2",
        "-translate-y-1/2",
        "rounded-full",
        "size-1",
        "bg-tick",
      ]);
    }

    const ink = partsOf(html, "-line");
    expect(ink.map((line) => line.attribute("points"))).toEqual(row.lines);
    for (const line of ink) {
      expect(line.classes).toEqual(["fill-none", "stroke-mark", "stroke-2"]);
    }
    expect(stylesOf(html, "-last")).toEqual(row.last);

    // What comes later in the markup lies on top.
    const lastTarget = html.search(/line-chart-target-(line|dot)"(?!.*line-chart-target-)/);
    const firstInk = html.search(/line-chart-(line|dot|last)"/);
    expect(lastTarget).toBeGreaterThan(-1);
    expect(firstInk === -1 || lastTarget < firstInk).toBe(true);
  });

  it.each([
    {
      what: "the caller's words for the last amount",
      targets: [null, 50],
      latestLabel: "Latest finalised month",
      words: ["Net worth", "Target", "Latest finalised month"],
    },
    {
      what: "Latest without them",
      targets: [50, 50],
      latestLabel: undefined,
      words: ["Net worth", "Target", "Latest"],
    },
    { what: "nothing without a target", targets: [], latestLabel: undefined, words: [] },
    {
      what: "nothing without a target, also with words for the last amount",
      targets: [],
      latestLabel: "Latest finalised month",
      words: [],
    },
  ])("has a key that says $what", ({ targets, latestLabel, words }) => {
    const html = render([50, 50], targets, latestLabel);
    const [chart = "", key = ""] = html.split(/(?=<div data-slot="line-chart-key")/);
    const marks = ["bg-mark", "border-dashed border-tick", "bg-needle"];

    const items = key.split(/(?=<span data-slot="line-chart-key-item")/).slice(1);
    expect(items.map((item) => item.replace(/<[^>]*>/g, ""))).toEqual(words);
    for (const [index, item] of items.entries()) {
      expect(item).toMatch(new RegExp(`<span aria-hidden="true" class="[^"]*${marks[index]}"`));
    }

    // Under the names of the periods, in the one image, so that it isn't read twice.
    expect(partsOf(chart, "-period")).toHaveLength(2);
    expect(html).toMatch(/^<div[^>]*role="img"/);
    expect(html.match(/role="/g)).toHaveLength(1);
    expect(key === "" || key.endsWith("</span></div></div>")).toBe(true);
  });

  it("says each period's target after its amount", () => {
    const html = renderToStaticMarkup(
      <LineChart
        label="Net worth"
        periods={[
          {
            label: "Jan",
            amount: 84200,
            text: "$84,200.00",
            target: 84000,
            targetText: "$84,000.00",
          },
          { label: "Feb", target: 86200, targetText: "$86,200.00" },
          { label: "Mar", amount: 88900, text: "$88,900.00" },
        ]}
        scale={scale}
      />,
    );
    expect(html).toContain(
      'aria-label="Net worth: Jan $84,200.00, target $84,000.00; Feb none, target $86,200.00; Mar $88,900.00"',
    );
  });

  it("makes room for amounts above and below the scale", () => {
    const html = render([-100, 50, 300]);
    expect(partsOf(html, "-line").map((line) => line.attribute("points"))).toEqual([
      "0,100 50,62.5 100,0",
    ]);
    expect(stylesOf(html, "-scale-label")).toEqual(["top:75%", "top:62.5%", "top:50%"]);
  });

  it("draws a hairline for each line of the scale, with its label at the left", () => {
    const html = render([0, 50, 100]);
    const lines = partsOf(html, "-scale-line");
    const labels = partsOf(html, "-scale-label");

    expect(labels.map(({ text }) => text)).toEqual(["0k", "50k", "100k"]);
    expect(stylesOf(html, "-scale-label")).toEqual(["top:100%", "top:50%", "top:0%"]);
    expect(lines.map((line) => [line.attribute("y1"), line.attribute("y2")])).toEqual([
      ["100", "100"],
      ["50", "50"],
      ["0", "0"],
    ]);
    for (const line of lines) {
      expect(line.classes).toContain("stroke-border");
      expect([line.attribute("x1"), line.attribute("x2")]).toEqual(["0", "100"]);
      expect(line.attribute("vector-effect")).toBe("non-scaling-stroke");
    }

    // The labels have the first column, in the row of the plot, which has the second.
    const [root] = partsOf(html, "");
    expect(root?.classes).toEqual(
      expect.arrayContaining(["grid", "grid-cols-[auto_minmax(0,1fr)]"]),
    );
    expect(partsOf(html, "-scale")[0]?.classes).toEqual(
      expect.arrayContaining(["col-start-1", "row-start-1"]),
    );
    expect(partsOf(html, "-plot")[0]?.classes).toEqual(
      expect.arrayContaining(["col-start-2", "row-start-1", "h-40", "md:h-48"]),
    );
  });

  it.each([
    {
      count: 12,
      wideOnly: ["P1", "P3", "P5", "P7", "P9", "P11"],
      ends: ["left:0%", "left:100%"],
    },
    { count: 5, wideOnly: ["P2", "P4"], ends: ["left:0%", "left:100%"] },
    { count: 1, wideOnly: [], ends: ["left:50%", "left:50%"] },
  ])("names $count periods, and every second one below 768px", ({ count, wideOnly, ends }) => {
    const amounts = Array.from({ length: count }, () => 50);
    const html = render(amounts);
    const names = partsOf(html, "-period");
    const places = stylesOf(html, "-period");

    expect(names.map(({ text }) => text)).toEqual(amounts.map((_, index) => `P${index + 1}`));
    expect([places.at(0), places.at(-1)]).toEqual(ends);
    // Each stands under its point of the line.
    const points = partsOf(html, "-line")[0]?.attribute("points")?.split(" ") ?? ["50,50"];
    expect(places).toEqual(points.map((point) => `left:${point.split(",")[0]}%`));

    const isWideOnly = (classes: string[]) =>
      classes.includes("hidden") && classes.includes("md:block");
    expect(names.filter(({ classes }) => isWideOnly(classes)).map(({ text }) => text)).toEqual(
      wideOnly,
    );
    expect(names.filter(({ classes }) => classes.includes("hidden"))).toHaveLength(wideOnly.length);
  });

  it("says every period in one text, with none for a missing amount", () => {
    const html = renderToStaticMarkup(
      <LineChart
        label="Net worth"
        periods={[
          { label: "Jan", amount: 84200, text: "$84,200.00" },
          { label: "Feb" },
          { label: "Mar", amount: 88900, text: "$88,900.00" },
        ]}
        scale={[
          { value: 80000, label: "80k" },
          { value: 85000, label: "85k" },
          { value: 90000, label: "90k" },
        ]}
      />,
    );
    expect(html.match(/role="/g)).toHaveLength(1);
    expect(html).toMatch(/^<div[^>]*role="img"/);
    expect(html).toContain('aria-label="Net worth: Jan $84,200.00; Feb none; Mar $88,900.00"');
  });

  it("is in the gallery with a full year, a missing month, and a target with a missing month", () => {
    const examples = entries.find((entry) => entry.name === "LineChart")?.examples ?? [];
    const shown = examples.map((example) => {
      const html = renderToStaticMarkup(example.render());
      const heard = partsOf(html, "")[0]?.attribute("aria-label") ?? "";
      return {
        periods: partsOf(html, "-period").length,
        missing: heard.match(/ none/g)?.length ?? 0,
        targets: heard.match(/, target /g)?.length ?? 0,
        key: partsOf(html, "-key-item").length,
      };
    });
    expect(shown).toEqual([
      { periods: 12, missing: 0, targets: 0, key: 0 },
      { periods: 12, missing: 1, targets: 0, key: 0 },
      { periods: 12, missing: 1, targets: 12, key: 3 },
    ]);
  });
});
