import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { DayBars, type DayBarsAmount, type DayBarsProps } from "./DayBars.tsx";

const label = "Tasks done out of tasks planned";

const render = (props: Omit<DayBarsProps, "label">) =>
  renderToStaticMarkup(<DayBars label={label} {...props} />);

/** The markup of each day's column. */
const columnsOf = (html: string) => html.split('data-slot="day-bars-day"').slice(1);

/** The opening tag of the part with this `data-slot`, and the text right after it. */
function part(html: string, slot: string) {
  const [, tag = "", text = ""] =
    html.match(new RegExp(`(<[^>]*data-slot="day-bars-${slot}"[^>]*>)([^<]*)`)) ?? [];
  const [, classes = ""] = tag.match(/class="([^"]*)"/) ?? [];
  const [, height] = tag.match(/style="height:([^";]*)/) ?? [];
  return { there: tag !== "", classes: classes.split(" "), height, text };
}

describe("DayBars", () => {
  const kinds = [
    { done: 5, planned: 10, bar: "100%", fill: "50%", count: "5/10" },
    { done: 2, planned: 8, bar: "80%", fill: "25%", count: "2/8" },
    { done: 5, planned: 5, bar: "50%", fill: "100%", count: "5/5" },
    { done: 0, planned: 4, bar: "40%", fill: "0%", count: "0/4" },
    { done: 7, planned: 5, bar: "70%", fill: "100%", count: "7/5" },
    { done: 2, planned: 0, bar: "20%", fill: "100%", count: "2/0" },
    { done: 0, planned: 0, bar: undefined, fill: undefined, count: "–" },
  ].map((kind, index) => ({ ...kind, index }));
  const everyKind = columnsOf(
    render({
      days: kinds.map(({ done, planned }, index) => ({
        day: `2027-01-${String(index + 4).padStart(2, "0")}`,
        done,
        planned,
      })),
    }),
  );

  it.each(kinds)("draws $done of $planned as a bar $bar high, $fill full, and $count", (kind) => {
    const column = everyKind[kind.index] ?? "";
    const [track, bar, fill] = [part(column, "track"), part(column, "bar"), part(column, "fill")];

    expect(part(column, "count").text).toBe(kind.count);
    expect(track.classes).toEqual(expect.arrayContaining(["h-24", "flex", "items-end"]));
    expect([bar.height, fill.height]).toEqual([kind.bar, kind.fill]);
    expect([bar.there, fill.there]).toEqual([kind.bar !== undefined, kind.fill !== undefined]);
    if (bar.there) {
      // The fill stands at the foot of the bar, as the bar does in its track.
      expect(bar.classes).toEqual(expect.arrayContaining(["bg-mark-muted", "flex", "items-end"]));
      expect(fill.classes).toContain("bg-mark");
    }
  });

  it("measures the bars against the most done when that is more than any day planned", () => {
    const columns = columnsOf(
      render({
        days: [
          { day: "2027-01-04", done: 7, planned: 5 },
          { day: "2027-01-05", done: 5, planned: 7 },
        ],
      }),
    );
    expect(columns.map((column) => part(column, "bar").height)).toEqual(["100%", "100%"]);
  });

  it("names a day by its weekday, with its date from 768px only", () => {
    const html = render({ days: [{ day: "2027-01-04", done: 5, planned: 6 }] });
    expect(html).toMatch(/data-slot="day-bars-name"[^>]*>Mon<span class="hidden md:inline"> 4</);
  });

  it("is half as tall when small, with the weekday alone under each bar", () => {
    const [monday = "", tuesday = ""] = columnsOf(
      render({
        size: "small",
        days: [
          { day: "2027-01-04", done: 5, planned: 6 },
          { day: "2027-01-05", done: 0, planned: 0 },
        ],
      }),
    );
    expect(part(monday, "track").classes).toContain("h-12");
    expect(part(monday, "track").classes).not.toContain("h-24");
    expect([part(monday, "bar").there, part(tuesday, "bar").there]).toEqual([true, false]);
    for (const [column, name] of [
      [monday, "Mon"],
      [tuesday, "Tue"],
    ] as const) {
      expect(part(column, "count").there).toBe(false);
      expect(column).toMatch(new RegExp(`data-slot="day-bars-name"[^>]*>${name}</`));
    }
  });

  it.each([
    { where: "on a day with a bar", today: "2027-01-04", marked: [true, false] },
    { where: "on an empty day", today: "2027-01-05", marked: [false, true] },
    { where: "left out", today: undefined, marked: [false, false] },
    { where: "not among the days", today: "2027-01-06", marked: [false, false] },
  ])("marks today and nothing else in red, with today $where", ({ today, marked }) => {
    const html = render({
      today,
      days: [
        { day: "2027-01-04", done: 7, planned: 5 },
        { day: "2027-01-05", done: 0, planned: 0 },
      ],
    });
    const columns = columnsOf(html);

    expect(columns.map((column) => part(column, "today").there)).toEqual(marked);
    expect(
      columns.map((column) => part(column, "name").classes.includes("text-foreground")),
    ).toEqual(marked);
    expect(
      columns.map((column) => part(column, "name").classes.includes("text-muted-foreground")),
    ).toEqual(marked.map((isToday) => !isToday));

    for (const column of columns.filter((_, index) => marked[index])) {
      // A thin line straight under the track, which it is placed against.
      expect(part(column, "track").classes).toContain("relative");
      expect(part(column, "today").classes).toEqual(
        expect.arrayContaining(["bg-needle", "absolute", "top-full", "h-0.5"]),
      );
    }
    expect(html.match(/needle|brand|destructive/g) ?? []).toHaveLength(
      marked.filter(Boolean).length,
    );
  });

  it.each(["default", "small"] as const)("says every day in one text, at size %s", (size) => {
    const html = render({
      size,
      today: "2027-01-01",
      days: [
        { day: "2026-12-31", done: 5, planned: 6 },
        { day: "2027-01-01", done: 2, planned: 4 },
        { day: "2027-01-02", done: 0, planned: 0 },
      ],
    });
    expect(html.match(/role="/g)).toHaveLength(1);
    expect(html).toMatch(/^<div[^>]*role="img"/);
    expect(html).toContain(
      `aria-label="${label}: Thu 31 Dec 5 of 6, Fri 1 Jan 2 of 4 today, Sat 2 Jan 0 of 0"`,
    );
  });

  const renderAmounts = (props: Omit<DayBarsProps, "label" | "days"> & { days: DayBarsAmount[] }) =>
    renderToStaticMarkup(<DayBars label="Hours worked" {...props} />);

  it.each([
    { where: "against the largest", amounts: [10, 5, 0], bars: ["100%", "50%", undefined] },
    { where: "not at all when all are 0", amounts: [0, 0], bars: [undefined, undefined] },
  ])("draws one amount per day as one ink bar, $where", ({ amounts, bars }) => {
    const html = renderAmounts({
      days: amounts.map((amount, index) => ({
        day: `2027-01-${11 + index}`,
        amount,
        text: `${amount}h 00`,
      })),
    });
    const drawn = columnsOf(html).map((column) => part(column, "bar"));

    expect(drawn.map((bar) => bar.height)).toEqual(bars);
    expect(drawn.map((bar) => bar.there)).toEqual(bars.map((bar) => bar !== undefined));
    for (const bar of drawn.filter(({ there }) => there)) {
      expect(bar.classes).toEqual(
        expect.arrayContaining(["bg-mark", "w-full", "max-w-10", "rounded-sm"]),
      );
    }
    expect(html).not.toMatch(/day-bars-fill|mark-muted|NaN/);
  });

  const workedDays: DayBarsAmount[] = [
    { day: "2027-01-11", amount: 485, text: "8h 05" },
    { day: "2027-01-14", amount: 312, text: "5h 12" },
    { day: "2027-01-15", amount: 0, text: "0h 00" },
  ];

  it.each([
    {
      size: "default",
      gaps: ["gap-1.5", "md:gap-3"],
      looks: [
        "text-ui font-medium text-foreground",
        "text-ui font-medium text-foreground",
        "text-ui font-medium text-foreground",
      ],
    },
    {
      size: "small",
      gaps: ["gap-1"],
      looks: [
        "whitespace-nowrap text-xs text-muted-foreground",
        "whitespace-nowrap text-xs font-medium text-foreground",
        "whitespace-nowrap text-xs text-muted-foreground",
      ],
    },
  ] as const)("shows the text of each amount over its weekday, at size $size", (row) => {
    const html = renderAmounts({ size: row.size, today: "2027-01-14", days: workedDays });
    const columns = columnsOf(html);
    const counts = columns.map((column) => part(column, "count"));

    expect(counts.map(({ text }) => text)).toEqual(["8h 05", "5h 12", "–"]);
    expect(counts.map(({ classes }) => classes.join(" "))).toEqual(row.looks);
    for (const column of columns) {
      expect(column).toMatch(/day-bars-track.*day-bars-count.*day-bars-name/);
    }

    const [, classes = ""] = html.match(/^<div[^>]*class="([^"]*)"/) ?? [];
    expect(classes.split(" ").filter((name) => name.includes("gap-"))).toEqual(row.gaps);

    expect(columns.map((column) => part(column, "today").there)).toEqual([false, true, false]);
    expect(part(columns[1] ?? "", "today").classes).toContain("bg-needle");
    expect(
      columns.map((column) => part(column, "name").classes.includes("text-foreground")),
    ).toEqual([false, true, false]);
  });

  it.each(["default", "small"] as const)("says every amount in one text, at size %s", (size) => {
    const html = renderAmounts({ size, today: "2027-01-14", days: workedDays });
    expect(html.match(/role="/g)).toHaveLength(1);
    expect(html).toContain(
      'aria-label="Hours worked: Mon 11 Jan 8h 05, Thu 14 Jan 5h 12 today, Fri 15 Jan none"',
    );
  });

  const renderMonths = (props: Omit<DayBarsProps, "label">) =>
    renderToStaticMarkup(<DayBars label="Savings rate" {...props} />);

  it.each([
    { size: "default", name: "Dec", gaps: ["gap-1.5", "md:gap-3"], tracking: [] },
    {
      size: "small",
      name: 'D<span class="hidden md:inline">ec</span>',
      gaps: ["gap-0.5", "md:gap-1.5"],
      tracking: ["max-md:tracking-[-0.03em]"],
    },
  ] as const)("names a month without its year, at size $size", (row) => {
    const { size, name, gaps, tracking } = row;
    const html = renderMonths({ size, days: [{ day: "2026-12", amount: 33, text: "33%" }] });
    const [, shown] = html.match(/data-slot="day-bars-name"[^>]*>(.*)<\/span><\/div>/) ?? [];
    expect(shown).toBe(name);
    for (const slot of ["count", "name"]) {
      const { classes } = part(html, slot);
      expect(classes.filter((each) => each.includes("tracking"))).toEqual(tracking);
    }

    const [, classes = ""] = html.match(/^<div[^>]*class="([^"]*)"/) ?? [];
    expect(classes.split(" ").filter((each) => each.includes("gap-"))).toEqual(gaps);
  });

  it("draws a month as one amount against the largest, with only the marked one in red", () => {
    const html = renderMonths({
      today: "2026-12",
      days: [
        { day: "2026-10", amount: 20, text: "20%" },
        { day: "2026-11", amount: 0, text: "0%" },
        { day: "2026-12", amount: 40, text: "40%" },
      ],
    });
    const columns = columnsOf(html);

    expect(columns.map((column) => part(column, "bar").height)).toEqual(["50%", undefined, "100%"]);
    expect(columns.map((column) => part(column, "bar").there)).toEqual([true, false, true]);
    expect(columns.map((column) => part(column, "count").text)).toEqual(["20%", "–", "40%"]);
    expect(columns.map((column) => part(column, "today").there)).toEqual([false, false, true]);
    expect(part(columns[2] ?? "", "today").classes).toContain("bg-needle");
    expect(html.match(/needle|brand|destructive/g)).toHaveLength(1);
  });

  it.each(["default", "small"] as const)(
    "says every month with its year, and which is marked, at size %s",
    (size) => {
      const html = renderMonths({
        size,
        today: "2026-12",
        days: [
          { day: "2026-11", amount: 0, text: "0%" },
          { day: "2026-12", amount: 33, text: "33%" },
        ],
      });
      expect(html).toContain('aria-label="Savings rate: Nov 2026 none, Dec 2026 33% marked"');
    },
  );

  it("shows twelve months in the gallery, at both sizes", () => {
    const examples = entries.find((entry) => entry.name === "DayBars")?.examples ?? [];
    const shown = examples
      .filter((example) => example.label.startsWith("Twelve months"))
      .map((example) => {
        const columns = columnsOf(renderToStaticMarkup(example.render()));
        const empty = columns.filter((column) => !part(column, "bar").there);
        return {
          label: example.label,
          months: columns.length,
          marked: columns.filter((column) => part(column, "today").there).length,
          empty: empty.map((column) => part(column, "count").text),
          track: part(columns[0] ?? "", "track").classes.filter((name) => name.startsWith("h-")),
        };
      });
    const year = { months: 12, marked: 1, empty: ["–"] };
    expect(shown).toEqual([
      { label: "Twelve months", ...year, track: ["h-24"] },
      { label: "Twelve months, small, in percent", ...year, track: ["h-12"] },
    ]);
  });
});
