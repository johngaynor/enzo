import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { MoneyField, type MoneyFieldProps } from "./MoneyField.tsx";

/** The opening tag of the first part with this `data-slot`, or nothing when it isn't there. */
const tagOf = (html: string, slot: string) =>
  html.match(new RegExp(`<[^>]*\\sdata-slot="${slot}"[^>]*>`))?.[0];

/** An attribute of that part, or nothing when the part or the attribute isn't there. */
const attr = (html: string, slot: string, name: string) =>
  tagOf(html, slot)?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const classesOf = (html: string, slot: string) => attr(html, slot, "class")?.split(" ") ?? [];

/** Every part's `data-slot`, in the order they show. */
const slotsOf = (html: string) => [...html.matchAll(/data-slot="([^"]*)"/g)].map((m) => m[1]);

/** The words in some HTML, without its tags. */
const textOf = (html: string) => html.replace(/<[^>]*>/g, "");

const renderField = (props: Partial<MoneyFieldProps> = {}) =>
  renderToStaticMarkup(<MoneyField label="Cash" value="" onValueChange={() => {}} {...props} />);

describe("MoneyField", () => {
  it.each([
    {
      unit: undefined,
      mark: "money-field-sign",
      order: ["money-field-sign", "money-field"],
      id: "m-sign",
      text: "$",
    },
    {
      unit: "%",
      mark: "money-field-unit",
      order: ["money-field", "money-field-unit"],
      id: "m-unit",
      text: "%",
    },
  ])("has a muted $text, heard with the input", ({ unit, mark, order, id, text }) => {
    const html = renderField({
      id: "m",
      unit,
      hint: "At the end of the month.",
      error: "Enter an amount.",
      "aria-describedby": "more",
    });
    expect(slotsOf(html)).toEqual([
      "field",
      "field-label",
      "money-field-row",
      ...order,
      "field-hint",
      "field-error",
    ]);
    expect(textOf(html)).toBe(`Cash${text}At the end of the month.Enter an amount.`);
    // The row ends before the hint, so what is under it has the whole width of the field.
    expect(html).toContain('</div><p data-slot="field-hint"');

    expect(attr(html, mark, "id")).toBe(id);
    expect(attr(html, "money-field", "aria-describedby")).toBe(`${id} m-hint m-error more`);
    expect(classesOf(html, mark)).toContain("text-muted-foreground");

    expect(classesOf(html, "money-field")).toEqual(
      expect.arrayContaining(["w-32", "shrink-0", "text-right"]),
    );
    expect(classesOf(html, "money-field")).not.toContain("w-full");
  });

  it.each([
    { unit: undefined, placeholder: undefined, shown: "0.00" },
    { unit: "%", placeholder: undefined, shown: undefined },
    { unit: undefined, placeholder: "1,000.00", shown: "1,000.00" },
    { unit: "%", placeholder: "20", shown: "20" },
  ])("asks for a decimal, with the placeholder $shown", ({ unit, placeholder, shown }) => {
    const html = renderField({ unit, placeholder });
    // React writes the attribute as `inputMode`, and HTML reads it in any case.
    expect(tagOf(html, "money-field")).toMatch(/\sinputmode="decimal"/i);
    expect(attr(html, "money-field", "placeholder")).toBe(shown);
  });

  it.each([
    { hideLabel: false, where: "at the left under its label" },
    { hideLabel: true, where: "at the right with its label hidden" },
  ])("stands $where", ({ hideLabel }) => {
    const html = renderField({ hideLabel });
    expect(attr(html, "money-field", "id")).toBeTruthy();
    expect(attr(html, "field-label", "for")).toBe(attr(html, "money-field", "id"));
    expect(textOf(html)).toBe("Cash$");
    expect(classesOf(html, "field-label").includes("sr-only")).toBe(hideLabel);
    expect(classesOf(html, "money-field-row").includes("justify-end")).toBe(hideLabel);
    // At the end of a list row, a long error wraps and doesn't squeeze the row's title.
    for (const slot of ["field-hint", "field-error"]) {
      for (const width of ["w-0", "min-w-full"]) {
        const wraps = classesOf(html, "field").includes(`*:data-[slot=${slot}]:${width}`);
        expect(wraps).toBe(hideLabel);
      }
    }
  });

  it("is invalid only with an error, or when the caller says so", () => {
    const invalid = (props: Partial<MoneyFieldProps>) =>
      attr(renderField(props), "money-field", "aria-invalid");
    expect(invalid({ hint: "At the end of the month." })).toBeUndefined();
    expect(invalid({ error: "Enter an amount." })).toBe("true");
    expect(invalid({ "aria-invalid": true })).toBe("true");
  });

  it("puts className around the whole field, and every other prop on the input", () => {
    const html = renderField({
      className: "max-w-sm",
      name: "cash",
      value: "4,210.55",
      disabled: true,
    });
    expect(classesOf(html, "field")).toContain("max-w-sm");
    expect(classesOf(html, "money-field")).not.toContain("max-w-sm");
    expect(attr(html, "money-field", "name")).toBe("cash");
    expect(attr(html, "money-field", "value")).toBe("4,210.55");
    expect(attr(html, "money-field", "disabled")).toBe("");
  });

  it("follows the density, suits a finger and shows the focus ring", () => {
    expect(classesOf(renderField(), "money-field")).toEqual(
      expect.arrayContaining([
        "h-(--control-h)",
        "pointer-coarse:min-h-11",
        "pointer-coarse:text-base",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "MoneyField")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      const has = {
        value: attr(html, "money-field", "value"),
        hint: tagOf(html, "field-hint"),
        error: tagOf(html, "field-error"),
        hiddenLabel: classesOf(html, "field-label").includes("sr-only"),
        unit: tagOf(html, "money-field-unit"),
        disabled: attr(html, "money-field", "disabled") === "",
      };
      const shown = Object.entries(has).filter(([, value]) => value);
      return [label, shown.map(([name]) => name)];
    });
    expect(states).toEqual([
      ["Empty", []],
      ["Filled", ["value"]],
      ["With a hidden label", ["value", "error", "hiddenLabel"]],
      ["With a unit", ["value", "unit"]],
      ["With a hint", ["value", "hint"]],
      ["With an error", ["value", "error"]],
      ["Disabled", ["value", "disabled"]],
    ]);
  });
});
