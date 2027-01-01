import { createRef } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ignoreHeldEnter, Month, type MonthProps } from "./Month.tsx";

/** April 2027 starts on a Thursday and ends on a Friday, so it has blanks at both ends. */
const render = (props: Partial<MonthProps> = {}) =>
  renderToStaticMarkup(
    <Month
      today="2027-04-12"
      value="2027-04-15"
      at="2027-04-15"
      onAtChange={() => {}}
      onPick={() => {}}
      dayRef={createRef()}
      {...props}
    />,
  );

/** The words in some HTML, without its tags. */
const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

/** What every place in the grid shows, and the opening tag of its button. */
const placesOf = (html: string) =>
  [...html.matchAll(/<td[^>]*>(.*?)<\/td>/g)].map(([, inside = ""]) => ({
    text: textOf(inside),
    button: inside.match(/<button[^>]*>/)?.[0] ?? "",
    marked: inside.includes('data-slot="date-picker-today"') && inside.includes("bg-brand"),
  }));

/** The dates whose place passes a check. */
const datesWhere = (html: string, check: (place: ReturnType<typeof placesOf>[number]) => boolean) =>
  placesOf(html)
    .filter(check)
    .map((place) => place.text);

const isFilled = ({ button }: { button: string }) =>
  attr(button, "class")?.split(" ").includes("bg-primary") ?? false;

describe("ignoreHeldEnter", () => {
  it.each([
    { key: "Enter", repeat: true, stopped: true },
    { key: "Enter", repeat: false, stopped: false },
    { key: "ArrowDown", repeat: true, stopped: false },
  ])("with $key, held: $repeat, stops the click: $stopped", ({ key, repeat, stopped }) => {
    let prevented = false;
    const preventDefault = () => {
      prevented = true;
    };
    ignoreHeldEnter({ key, repeat, preventDefault });
    expect(prevented).toBe(stopped);
  });
});

describe("Month", () => {
  it("shows the month of the day it is at, under its name", () => {
    const html = render({ at: "2028-02-29" });
    const grid = html.match(/<table[^>]*>/)?.[0] ?? "";
    expect(attr(grid, "role")).toBe("grid");
    const name = html.match(new RegExp(`id="${attr(grid, "aria-labelledby")}"[^>]*>([^<]*)<`));
    expect(name?.[1]).toBe("February 2028");
    expect(datesWhere(html, ({ text }) => text !== "")).toHaveLength(29);
  });

  it("starts its weeks on Monday", () => {
    const headings = [...render().matchAll(/<th[^>]*>([^<]*)<\/th>/g)].map(([, text]) => text);
    expect(headings).toEqual(["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]);
  });

  it("has a button to the month before and one to the month after", () => {
    const html = render();
    const before = html.indexOf('aria-label="Show the month before"');
    const after = html.indexOf('aria-label="Show the month after"');
    expect(before).toBeGreaterThan(-1);
    expect(after).toBeGreaterThan(before);
  });

  it("leaves the places before the 1st and after the last day blank", () => {
    const places = placesOf(render());
    expect(places).toHaveLength(35);
    expect(places.map(({ text }) => text)).toEqual([
      ...["", "", ""],
      ...Array.from({ length: 30 }, (_, i) => String(i + 1)),
      ...["", ""],
    ]);
    expect(places.filter(({ button }) => button === "")).toHaveLength(5);
  });

  it.each([
    { name: "both in the month", props: {}, picked: ["15"], today: ["12"] },
    { name: "today picked", props: { value: "2027-04-12" }, picked: ["12"], today: ["12"] },
    { name: "none picked", props: { value: "" }, picked: [], today: ["12"] },
    { name: "neither in the month", props: { at: "2027-05-15" }, picked: [], today: [] },
  ])("fills the picked day and marks today, with $name", ({ props, picked, today }) => {
    const html = render(props);
    expect(datesWhere(html, isFilled)).toEqual(picked);
    expect(datesWhere(html, ({ button }) => attr(button, "aria-pressed") === "true")).toEqual(
      picked,
    );
    expect(datesWhere(html, ({ marked }) => marked)).toEqual(today);
    expect(datesWhere(html, ({ button }) => attr(button, "aria-current") === "date")).toEqual(
      today,
    );
  });

  it("names each day for a screen reader as the field shows it", () => {
    const names = (html: string) => placesOf(html).map(({ button }) => attr(button, "aria-label"));
    expect(names(render())).toContain("Thu 15 Apr");
    expect(names(render({ at: "2028-04-15" }))).toContain("Sat 15 Apr 2028");
  });

  it("is reached by Tab at the day it is at only", () => {
    const html = render({ at: "2027-04-20" });
    expect(datesWhere(html, ({ button }) => attr(button, "tabindex") === "0")).toEqual(["20"]);
    expect(datesWhere(html, ({ button }) => attr(button, "tabindex") === "-1")).toHaveLength(29);
  });

  it("has days that suit a finger and show the focus ring", () => {
    for (const { button } of placesOf(render()).filter((place) => place.button !== "")) {
      expect(attr(button, "class")?.split(" ")).toEqual(
        expect.arrayContaining([
          "pointer-coarse:min-h-11",
          "pointer-coarse:min-w-11",
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
        ]),
      );
    }
  });
});
