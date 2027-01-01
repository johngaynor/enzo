import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Timeline, type TimelineProps } from "./Timeline.tsx";

/** Stands in for the router's link, which the web app passes. */
function TestLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

type Bar = TimelineProps["rows"][number]["bars"][number];

/** The first quarter of 2027, which has 90 days: 31, 28 and 31. */
const quarter = { from: "2027-01-01", to: "2027-03-31" };

const bar = (more: Partial<Bar> = {}): Bar => ({
  label: "Complete a 10-mile run",
  start: "2027-01-04",
  end: "2027-02-14",
  state: "in-progress",
  ...more,
});

const rowOf = (...bars: Bar[]) => ({ id: "row", name: "Complete a 10-mile run", bars });

const render = (props: Partial<TimelineProps> = {}) =>
  renderToStaticMarkup(
    <Timeline
      label="Goals and deliverables by date"
      heading="Goals and deliverables"
      {...quarter}
      today="2027-01-14"
      rows={[]}
      {...props}
    />,
  );

/** Each part with this `data-slot`: its opening tag, classes, and the text before its tag closes. */
function partsOf(html: string, slot: string) {
  const found = html.matchAll(
    new RegExp(`<(\\w+)([^>]*data-slot="${slot}"[^>]*)>(.*?)</\\1>`, "g"),
  );
  return [...found].map(([, , tag = "", inside = ""]) => ({
    tag,
    classes: (tag.match(/class="([^"]*)"/)?.[1] ?? "")
      .replaceAll("&gt;", ">")
      .replaceAll("&amp;", "&")
      .split(" "),
    text: inside.replace(/<[^>]*>/g, ""),
  }));
}

/** A percentage of a part's inline style, to two decimals. */
function percent(tag: string, side: "left" | "right" | "width") {
  const value = tag.match(new RegExp(`[";]${side}:([^%;"]*)%`))?.[1];
  return value === undefined ? undefined : Number(Number(value).toFixed(2));
}

const ring = [
  "focus-visible:ring-2",
  "focus-visible:ring-ring",
  "focus-visible:ring-offset-2",
  "focus-visible:ring-offset-background",
];

describe("Timeline", () => {
  it.each([
    {
      ...quarter,
      columns: [
        [34.44, "January"],
        [31.11, "February"],
        [34.44, "March"],
      ],
    },
    {
      // Five days are too few for a name.
      from: "2027-01-20",
      to: "2027-03-05",
      columns: [
        [26.67, "January"],
        [62.22, "February"],
        [11.11, ""],
      ],
    },
    {
      // Seven are enough.
      from: "2027-01-25",
      to: "2027-02-28",
      columns: [
        [20, "January"],
        [80, "February"],
      ],
    },
    {
      from: "2026-12-01",
      to: "2027-01-31",
      columns: [
        [50, "December"],
        [50, "January"],
      ],
    },
  ])("draws a column per month from $from to $to, as wide as its days", ({ from, to, columns }) => {
    const html = render({ from, to });
    const drawn = partsOf(html, "timeline-month");
    expect(drawn.map(({ tag, text }) => [percent(tag, "width"), text])).toEqual(columns);
    // The hairlines down the rows stand under the same columns.
    const lines = partsOf(html, "timeline-month-line");
    expect(lines.map(({ tag }) => percent(tag, "width"))).toEqual(columns.map(([width]) => width));
  });

  it.each([
    {
      // It starts on a Friday, and three days are enough for a heading.
      from: "2027-01-01",
      to: "2027-01-31",
      columns: [
        [9.68, "1 Jan"],
        [22.58, "4 Jan"],
        [22.58, "11 Jan"],
        [22.58, "18 Jan"],
        [22.58, "25 Jan"],
      ],
    },
    {
      // Two days and one day are too few.
      from: "2027-05-01",
      to: "2027-05-31",
      columns: [
        [6.45, ""],
        [22.58, "3 May"],
        [22.58, "10 May"],
        [22.58, "17 May"],
        [22.58, "24 May"],
        [3.23, ""],
      ],
    },
    {
      from: "2026-12-30",
      to: "2027-01-10",
      columns: [
        [41.67, "30 Dec"],
        [58.33, "4 Jan"],
      ],
    },
    {
      // Inside one week.
      from: "2027-01-12",
      to: "2027-01-14",
      columns: [[100, "12 Jan"]],
    },
  ])("draws a column per week from $from to $to, as wide as its days", ({ from, to, columns }) => {
    const html = render({ from, to, scale: "weeks" });
    const drawn = partsOf(html, "timeline-week");
    expect(drawn.map(({ tag, text }) => [percent(tag, "width"), text])).toEqual(columns);
    const lines = partsOf(html, "timeline-week-line");
    expect(lines.map(({ tag }) => percent(tag, "width"))).toEqual(columns.map(([width]) => width));
  });

  it.each(["months", "weeks"] as const)("places a bar and today by their days in %s", (scale) => {
    const html = render({
      from: "2027-01-01",
      to: "2027-01-31",
      scale,
      rows: [rowOf(bar({ start: "2027-01-04", end: "2027-01-10" }))],
    });
    const [drawn] = partsOf(html, "timeline-bar");
    expect(percent(drawn?.tag ?? "", "left")).toBe(9.68);
    expect(percent(drawn?.tag ?? "", "width")).toBe(22.58);
    for (const slot of ["timeline-today", "timeline-today-day"]) {
      expect(percent(partsOf(html, slot)[0]?.tag ?? "", "left")).toBe(43.55);
    }
  });

  it.each([
    { where: "inside", start: "2027-01-04", end: "2027-02-14", left: 3.33, width: 46.67, cut: [] },
    {
      where: "on one day",
      start: "2027-01-04",
      end: "2027-01-04",
      left: 3.33,
      width: 1.11,
      cut: [],
    },
    {
      where: "from edge to edge",
      start: "2027-01-01",
      end: "2027-03-31",
      left: 0,
      width: 100,
      cut: [],
    },
    {
      where: "past the left edge",
      start: "2026-12-20",
      end: "2027-01-03",
      left: 0,
      width: 3.33,
      cut: ["rounded-l-none"],
    },
    {
      where: "past the right edge",
      start: "2027-03-15",
      end: "2027-04-10",
      left: 81.11,
      width: 18.89,
      cut: ["rounded-r-none"],
    },
    {
      where: "past both edges",
      start: "2026-12-20",
      end: "2027-04-10",
      left: 0,
      width: 100,
      cut: ["rounded-l-none", "rounded-r-none"],
    },
  ])("places a bar $where", ({ start, end, left, width, cut }) => {
    const [drawn] = partsOf(render({ rows: [rowOf(bar({ start, end }))] }), "timeline-bar");
    expect(percent(drawn?.tag ?? "", "left")).toBe(left);
    expect(percent(drawn?.tag ?? "", "width")).toBe(width);
    expect(drawn?.classes).toContain("rounded-sm");
    expect(drawn?.classes.filter((name) => /^rounded-.-none$/.test(name))).toEqual(cut);
  });

  it("draws no bar that is wholly outside the range, and keeps its row", () => {
    const html = render({
      rows: [
        {
          id: "before",
          name: "Chapter 1 draft",
          bars: [bar({ start: "2026-12-01", end: "2026-12-31" })],
        },
        {
          id: "after",
          name: "Chapter 7 draft",
          bars: [bar({ start: "2027-04-01", end: "2027-04-30" })],
        },
      ],
    });
    expect(partsOf(html, "timeline-bar")).toEqual([]);
    expect(partsOf(html, "timeline-name").map(({ text }) => text)).toEqual([
      "Chapter 1 draft",
      "Chapter 7 draft",
    ]);
  });

  it.each([
    { state: "in-progress", look: ["bg-brand"] },
    { state: "overdue", look: ["bg-state-off-track"] },
    { state: "finished", look: ["bg-mark-muted"] },
    { state: "upcoming", look: ["border", "border-input"] },
  ] as const)("draws a bar that is $state as $look", ({ state, look }) => {
    const [drawn] = partsOf(render({ rows: [rowOf(bar({ state }))] }), "timeline-bar");
    expect(drawn?.classes.filter((name) => /^(bg|border)/.test(name))).toEqual(look);
  });

  it("draws a bar with no state as a thin line", () => {
    const [drawn] = partsOf(render({ rows: [rowOf(bar({ state: undefined }))] }), "timeline-bar");
    expect(drawn?.classes.filter((name) => /^(h-|bg-|border|rounded)/.test(name))).toEqual([
      "h-0.5",
      "bg-tick",
    ]);
  });

  it.each([
    { target: "2027-01-01", at: 1.11, heard: "Target date, Fri 1 Jan" },
    { target: "2027-03-28", at: 96.67, heard: "Target date, Sun 28 Mar" },
    { target: "2027-03-31", at: 100, heard: "Target date, Wed 31 Mar" },
  ])("marks the target $target at the end of its day", ({ target, at, heard }) => {
    const [drawn] = partsOf(render({ rows: [{ ...rowOf(), target }] }), "timeline-target");
    expect(drawn?.tag).toContain('role="img"');
    expect(drawn?.tag).toContain(`aria-label="${heard}"`);
    // 9px, turned, with its middle on the place.
    expect(drawn?.classes).toEqual(
      expect.arrayContaining([
        "size-2.25",
        "rotate-45",
        "-translate-x-1/2",
        "-translate-y-1/2",
        "bg-foreground",
      ]),
    );
    // It keeps half its width from the edge, where it would be cut and add scroll.
    const [, place, most] = drawn?.tag.match(/style="left:min\(([\d.]+)%, ([^"]*)\)"/) ?? [];
    expect(Number(Number(place).toFixed(2))).toBe(at);
    expect(most).toBe("100% - var(--spacing) * 1.6");
  });

  it.each(["2026-12-31", "2027-04-01"])(
    "doesn't mark the target %s, which is outside the range, and keeps its row",
    (target) => {
      const html = render({ rows: [{ ...rowOf(), target }] });
      expect(partsOf(html, "timeline-target")).toEqual([]);
      expect(partsOf(html, "timeline-name").map(({ text }) => text)).toEqual([
        "Complete a 10-mile run",
      ]);
    },
  );

  it.each([
    { level: "group", above: ["mt-2"], weight: ["font-semibold"], indent: ["pl-3", "md:pl-4"] },
    { level: "item", above: [], weight: [], indent: ["pl-5", "md:pl-7"] },
    { level: undefined, above: [], weight: [], indent: ["pl-3", "md:pl-4"] },
  ] as const)("sets out a row whose level is $level", ({ level, above, weight, indent }) => {
    const html = render({ rows: [{ ...rowOf(), level }] });
    const classesOf = (slot: string, pattern: RegExp) =>
      partsOf(html, slot)[0]?.classes.filter((name) => pattern.test(name));
    expect(classesOf("timeline-row", /^m[ty]?-/)).toEqual(above);
    expect(classesOf("timeline-name", /^font-/)).toEqual(weight);
    expect(classesOf("timeline-name-column", /^(md:)?pl-/)).toEqual(indent);
  });

  it.each([
    { where: "before the bar", movedFrom: "2027-01-02", at: 2.22 },
    { where: "inside the bar", movedFrom: "2027-02-07", at: 42.22 },
    { where: "after the bar", movedFrom: "2027-02-21", at: 57.78 },
    { where: "on the range's last day", movedFrom: "2027-03-31", at: 100 },
  ])("marks the end of the day a bar moved from, $where", ({ movedFrom, at }) => {
    const ticks = partsOf(render({ rows: [rowOf(bar({ movedFrom }))] }), "timeline-moved-from");
    expect(ticks.map(({ tag }) => percent(tag, "left"))).toEqual([at]);
    // 2px wide and 20px tall, and wholly within the day, so that the last one makes nothing scroll.
    expect(ticks[0]?.classes).toEqual(
      expect.arrayContaining(["bg-foreground", "w-0.5", "h-5", "-ml-0.5"]),
    );
  });

  it("draws the day a bar moved from over every bar of its row", () => {
    const html = render({
      rows: [
        rowOf(
          bar({ movedFrom: "2027-02-21" }),
          bar({ label: "Run a 15 km race", start: "2027-02-15", end: "2027-03-07" }),
        ),
      ],
    });
    const slots = [...html.matchAll(/data-slot="(timeline-bar|timeline-moved-from)"/g)];
    expect(slots.map(([, slot]) => slot)).toEqual([
      "timeline-bar",
      "timeline-bar",
      "timeline-moved-from",
    ]);
  });

  it.each([
    {
      why: "the day is before the range",
      more: { movedFrom: "2026-12-31" },
      heard: [
        "Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb, moved from Thu 31 Dec 2026",
      ],
    },
    {
      why: "the day is after the range",
      more: { movedFrom: "2027-04-01" },
      heard: ["Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb, moved from Thu 1 Apr"],
    },
    {
      why: "the bar is outside the range",
      more: { start: "2027-04-01", end: "2027-04-30", movedFrom: "2027-03-20" },
      heard: [],
    },
    {
      why: "the day is the bar's last",
      more: { movedFrom: "2027-02-14" },
      heard: ["Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb"],
    },
  ])("doesn't mark the day a bar moved from when $why", ({ more, heard }) => {
    const html = render({ rows: [rowOf(bar(more))] });
    expect(partsOf(html, "timeline-moved-from")).toEqual([]);
    expect(html).not.toContain("Due date before it moved");
    const labels = partsOf(html, "timeline-bar").map(
      ({ tag }) => tag.match(/aria-label="([^"]*)"/)?.[1],
    );
    expect(labels).toEqual(heard);
  });

  it.each([
    { today: "2027-01-14", at: 15, day: "Thu 14 Jan", side: "left" },
    { today: "2027-01-01", at: 0.56, day: "Fri 1 Jan", side: "left" },
    { today: "2027-03-13", at: 79.44, day: "Sat 13 Mar", side: "left" },
    // In the last fifth the day is placed from the right edge, and so ends at the line.
    { today: "2027-03-14", at: 80.56, day: "Sun 14 Mar", side: "right" },
    { today: "2027-03-31", at: 99.44, day: "Wed 31 Mar", side: "right" },
  ] as const)("marks $today with a line and its day", ({ today, at, day, side }) => {
    const html = render({ today });
    const [line] = partsOf(html, "timeline-today");
    expect(line?.classes).toContain("bg-needle");
    expect(percent(line?.tag ?? "", "left")).toBe(at);

    const [shown] = partsOf(html, "timeline-today-day");
    expect(shown?.text).toBe(`Today, ${day}`);
    expect(percent(shown?.tag ?? "", side)).toBe(
      side === "left" ? at : Number((100 - at).toFixed(2)),
    );
    expect(percent(shown?.tag ?? "", side === "left" ? "right" : "left")).toBeUndefined();
  });

  it.each(["2026-12-31", "2027-04-01"])("doesn't mark %s, which is outside the range", (today) => {
    const html = render({ today });
    expect(html).not.toContain('data-slot="timeline-today"');
    expect(html).not.toContain('data-slot="timeline-today-day"');
  });

  it("always has its legend, with no rows and with today outside", () => {
    const legend = partsOf(render({ today: "2027-04-01" }), "timeline-legend-item");
    expect(legend.map(({ text }) => text)).toEqual([
      "Finished",
      "In progress",
      "Overdue",
      "Upcoming",
      "Today",
    ]);
  });

  it("names the target date in its legend when a row has one", () => {
    const html = render({ rows: [{ ...rowOf(), target: "2027-03-28" }] });
    const legend = partsOf(html, "timeline-legend-item");
    expect(legend.map(({ text }) => text)).toEqual([
      "Finished",
      "In progress",
      "Overdue",
      "Upcoming",
      "Target date",
      "Today",
    ]);
  });

  it("names the day a bar moved from last in its legend", () => {
    const html = render({ rows: [rowOf(bar({ movedFrom: "2027-02-07" }))] });
    expect(partsOf(html, "timeline-legend-item").map(({ text }) => text)).toEqual([
      "Finished",
      "In progress",
      "Overdue",
      "Upcoming",
      "Today",
      "Due date before it moved",
    ]);
  });

  it.each([
    { more: {}, heard: "Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb" },
    {
      more: {
        label: "Run a half marathon",
        state: undefined,
        start: "2027-01-01",
        end: "2027-03-28",
      },
      heard: "Run a half marathon, Fri 1 Jan to Sun 28 Mar",
    },
    {
      more: { movedFrom: "2027-02-07" },
      heard: "Complete a 10-mile run, in progress, Mon 4 Jan to Sun 14 Feb, moved from Sun 7 Feb",
    },
    {
      more: { label: "Finish lessons 1 to 20", state: "overdue", end: "2027-01-10" },
      heard: "Finish lessons 1 to 20, overdue, Mon 4 Jan to Sun 10 Jan",
    },
    {
      more: {
        label: "Run a 15 km race",
        state: "upcoming",
        start: "2027-02-15",
        end: "2027-03-07",
      },
      heard: "Run a 15 km race, upcoming, Mon 15 Feb to Sun 7 Mar",
    },
    {
      // Cut at the edge, it still says its real days.
      more: {
        label: "Build a 10 km base",
        state: "finished",
        start: "2026-12-20",
        end: "2027-01-03",
      },
      heard: "Build a 10 km base, finished, Sun 20 Dec 2026 to Sun 3 Jan",
    },
    {
      more: { label: "Buy race shoes", state: "finished", end: "2027-01-04" },
      heard: "Buy race shoes, finished, Mon 4 Jan",
    },
  ] as const)("says '$heard'", ({ more, heard }) => {
    const [drawn] = partsOf(render({ rows: [rowOf(bar(more))] }), "timeline-bar");
    expect(drawn?.tag).toContain('role="img"');
    expect(drawn?.tag).toContain(`aria-label="${heard}"`);
  });

  it("scrolls inside itself, by keyboard too, in a region with its label", () => {
    const html = render();
    const [region] = partsOf(html, "timeline-region");
    expect(region?.tag).toContain('aria-label="Goals and deliverables by date"');
    expect(region?.tag).toContain('tabindex="0"');
    expect(region?.classes).toEqual(expect.arrayContaining(["overflow-x-auto", ...ring]));
    // 760px, and 880px from 768px wide.
    expect(partsOf(html, "timeline-content")[0]?.classes).toEqual(
      expect.arrayContaining(["min-w-190", "md:min-w-220"]),
    );
  });

  it("gives a link as a name the focus ring and a 44px target", () => {
    const html = render({
      rows: [{ id: "row", name: <a href="#run">Complete a 10-mile run</a>, bars: [] }],
    });
    const [name] = partsOf(html, "timeline-name");
    expect(name?.classes).toEqual(
      expect.arrayContaining([
        "[&>a]:block",
        "pointer-coarse:[&>a]:min-h-11",
        ...ring.map((part) => `[&>a]:${part}`),
      ]),
    );
    // The name's own box would cut off the link's ring.
    expect(name?.classes).not.toContain("truncate");
    expect(name?.classes).not.toContain("overflow-hidden");
  });

  it("makes a bar with a link that link, as tall as the row and named as the bar", () => {
    const link = <TestLink href="#run" id="run" />;
    const [plain] = partsOf(render({ rows: [rowOf(bar())] }), "timeline-bar");
    const html = render({ rows: [rowOf(bar({ link }))] });
    const [linked] = partsOf(html, "timeline-bar");
    const nameOf = (tag = "") => tag.match(/aria-label="([^"]*)"/)?.[1];

    expect(html).toMatch(/<a\b[^>]*data-slot="timeline-bar"/);
    expect(linked?.tag).toContain('href="#run"');
    expect(linked?.tag).toContain('id="run"');
    expect(linked?.tag).not.toContain("role=");
    expect(nameOf(linked?.tag)).toBe(nameOf(plain?.tag));
    for (const side of ["left", "width"] as const) {
      expect(percent(linked?.tag ?? "", side)).toBe(percent(plain?.tag ?? "", side));
    }
    expect(linked?.classes).toEqual(expect.arrayContaining(["absolute", "inset-y-0"]));
  });

  it("draws a bar with a link as one without, with the focus ring round what is drawn", () => {
    const own = { state: "upcoming", start: "2026-12-20", end: "2027-04-10" } as const;
    const isLook = (name: string) => /^(h-|bg-|border|rounded)/.test(name);
    const [plain] = partsOf(render({ rows: [rowOf(bar(own))] }), "timeline-bar");
    const html = render({ rows: [rowOf(bar({ ...own, link: <TestLink href="#run" /> }))] });
    const [linked] = partsOf(html, "timeline-bar");
    const [look] = partsOf(html, "timeline-bar-look");

    expect(look?.classes.filter(isLook)).toEqual(plain?.classes.filter(isLook));
    expect(linked?.classes.filter(isLook)).toEqual([]);
    // The ring shows only when the link is the group that its look watches.
    expect(linked?.classes).toContain("group/bar");
    expect(look?.classes).toEqual(
      expect.arrayContaining(ring.map((part) => `group-${part.replace(":", "/bar:")}`)),
    );
  });

  it("makes a link of no other bar in the row", () => {
    const html = render({
      rows: [
        rowOf(
          bar({ link: <TestLink href="#run" /> }),
          bar({ label: "Run a 15 km race" }),
          bar({ label: "Run a half marathon", state: undefined }),
        ),
      ],
    });
    const bars = [...html.matchAll(/<(\w+)([^>]*data-slot="timeline-bar"[^>]*)>/g)];
    expect(bars.map(([, element, tag]) => [element, tag?.includes('role="img"')])).toEqual([
      ["a", false],
      ["span", true],
      ["span", true],
    ]);
    expect(html.match(/<a\b/g)).toHaveLength(1);
  });

  it("lets a press through the marks that lie over a bar", () => {
    const html = render({
      rows: [{ ...rowOf(bar({ movedFrom: "2027-02-07" })), target: "2027-02-10" }],
    });
    for (const slot of ["timeline-moved-from", "timeline-target"]) {
      expect(partsOf(html, slot)[0]?.classes).toContain("pointer-events-none");
    }
  });
});
