import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { DatePicker, type DatePickerProps } from "./DatePicker.tsx";

const render = (props: Partial<DatePickerProps> = {}) =>
  renderToStaticMarkup(
    <DatePicker
      label="Target date"
      today="2027-01-12"
      value="2027-01-14"
      onValueChange={() => {}}
      {...props}
    />,
  );

/** The opening tag of the part with this `data-slot`, or nothing when it isn't there. */
const tagOf = (html: string, slot: string) =>
  html.match(new RegExp(`<[^>]*\\sdata-slot="${slot}"[^>]*>`))?.[0];

/** An attribute of that part, or nothing when the part or the attribute isn't there. */
const attr = (html: string, slot: string, name: string) =>
  tagOf(html, slot)?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const classesOf = (html: string, slot: string) => attr(html, slot, "class")?.split(" ") ?? [];

/** What the field shows, and whether that is muted. */
const shownIn = (html: string) => ({
  text: html.match(/data-slot="date-picker-value"[^>]*>([^<]*)</)?.[1],
  muted: classesOf(html, "date-picker-value").includes("text-muted-foreground"),
});

/** The sentence under the field that says what is wrong, or nothing when there is none. */
const errorIn = (html: string) => html.match(/data-slot="field-error".*?<\/svg>([^<]*)<\/p>/)?.[1];

describe("DatePicker", () => {
  it.each([
    { value: "2027-01-14", text: "Thu 14 Jan", muted: false },
    { value: "2028-01-14", text: "Fri 14 Jan 2028", muted: false },
    { value: "", text: "Pick a day", muted: true },
    { value: "2027-02-29", text: "Pick a day", muted: true },
  ])("with '$value' shows $text, and a screen reader hears the label too", (row) => {
    const html = render({ value: row.value });
    expect(shownIn(html)).toEqual({ text: row.text, muted: row.muted });
    expect(attr(html, "date-picker", "aria-label")).toBe(`Target date, ${row.text}`);
  });

  it("is a button under its label, which points at it", () => {
    const html = render();
    expect(tagOf(html, "date-picker")).toMatch(/^<button/);
    expect(attr(html, "date-picker", "type")).toBe("button");
    expect(html).toContain(">Target date</label>");
    expect(attr(html, "date-picker", "id")).toBeTruthy();
    expect(attr(html, "field-label", "for")).toBe(attr(html, "date-picker", "id"));
  });

  it("can keep its label for a screen reader only", () => {
    const html = render({ hideLabel: true });
    expect(classesOf(html, "field-label")).toContain("sr-only");
    expect(attr(html, "date-picker", "aria-label")).toBe("Target date, Thu 14 Jan");
    expect(classesOf(render(), "field-label")).not.toContain("sr-only");
  });

  it.each([
    { error: "Pick a target date.", shown: "Pick a target date.", invalid: "true" },
    { error: undefined, shown: undefined, invalid: undefined },
  ])("with the error '$error' shows it under the field, which it describes", (row) => {
    const html = render({ value: "", error: row.error });
    expect(errorIn(html)).toBe(row.shown);
    expect(attr(html, "date-picker", "aria-invalid")).toBe(row.invalid);
    expect(attr(html, "date-picker", "aria-describedby")).toBe(attr(html, "field-error", "id"));
    expect(html.indexOf('data-slot="field-error"') > html.indexOf('data-slot="date-picker"')).toBe(
      row.error !== undefined,
    );
  });

  it("can be disabled", () => {
    expect(attr(render({ disabled: true }), "date-picker", "disabled")).toBe("");
    expect(attr(render(), "date-picker", "disabled")).toBeUndefined();
  });

  it("puts className around the whole field", () => {
    const html = render({ className: "max-w-sm" });
    expect(classesOf(html, "field")).toContain("max-w-sm");
    expect(classesOf(html, "date-picker")).not.toContain("max-w-sm");
  });

  it("fills its width, follows the density, suits a finger and shows the focus ring", () => {
    expect(classesOf(render(), "date-picker")).toEqual(
      expect.arrayContaining([
        "w-full",
        "border-input",
        "h-(--control-h)",
        "pointer-coarse:min-h-11",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "DatePicker")?.examples ?? [];
    const states = examples.map((example) => {
      const html = renderToStaticMarkup(example.render());
      const disabled = attr(html, "date-picker", "disabled") === "";
      return [example.label, shownIn(html).text, disabled, errorIn(html)];
    });
    expect(states).toEqual([
      ["A day picked", "Thu 14 Jan", false, undefined],
      ["A day in another year", "Fri 14 Jan 2028", false, undefined],
      ["No day picked", "Pick a day", false, undefined],
      ["With an error", "Pick a day", false, "Pick a target date."],
      ["Hidden label", "Thu 14 Jan", false, undefined],
      ["Disabled", "Thu 14 Jan", true, undefined],
    ]);
  });
});
