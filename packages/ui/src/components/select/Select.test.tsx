import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Select, type SelectProps } from "./Select.tsx";

/** The opening tag of the part with this `data-slot`, or nothing when it isn't there. */
const tagOf = (html: string, slot: string) =>
  html.match(new RegExp(`<[^>]*\\sdata-slot="${slot}"[^>]*>`))?.[0];

/** An attribute of that part, or nothing when the part or the attribute isn't there. */
const attr = (html: string, slot: string, name: string) =>
  tagOf(html, slot)?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const classesOf = (html: string, slot: string) => attr(html, slot, "class")?.split(" ") ?? [];

/** The text that the closed control shows, or nothing when the control isn't there. */
const shownOf = (html: string) =>
  html.match(/<span[^>]*\sdata-slot="select-value"[^>]*>([^<]*)<\/span>/)?.[1];

const isMuted = (html: string) => classesOf(html, "select-value").includes("text-muted-foreground");

const render = (props: Partial<SelectProps> = {}) =>
  renderToStaticMarkup(
    <Select
      label="Goal"
      options={[
        { value: "run", label: "Run a half marathon" },
        { value: "book", label: "Finish the book" },
      ]}
      value="book"
      onValueChange={() => {}}
      {...props}
    />,
  );

describe("Select", () => {
  it.each([
    {
      when: "one is picked",
      props: { value: "book", placeholder: "Pick a goal" },
      shown: "Finish the book",
      muted: false,
    },
    {
      when: "none is picked",
      props: { value: null, placeholder: "Pick a goal" },
      shown: "Pick a goal",
      muted: true,
    },
    {
      when: "none is picked, with no placeholder",
      props: { value: null },
      shown: "",
      muted: true,
    },
    {
      when: "the value is no option's",
      props: { value: "gone", placeholder: "Pick a goal" },
      shown: "Pick a goal",
      muted: true,
    },
  ])("shows '$shown' when $when", ({ props, shown, muted }) => {
    const html = render(props);
    expect(shownOf(html)).toBe(shown);
    expect(isMuted(html)).toBe(muted);
  });

  it("links the label to the control, and can keep it for a screen reader", () => {
    const shown = render();
    const hidden = render({ hideLabel: true });
    for (const html of [shown, hidden]) {
      expect(attr(html, "select", "id")).toBeTruthy();
      expect(attr(html, "field-label", "for")).toBe(attr(html, "select", "id"));
      expect(html).toContain(">Goal</label>");
    }
    expect(classesOf(shown, "field-label")).not.toContain("sr-only");
    expect(classesOf(hidden, "field-label")).toContain("sr-only");
  });

  it("can be disabled", () => {
    expect(attr(render(), "select", "disabled")).toBeUndefined();
    expect(attr(render({ disabled: true }), "select", "disabled")).toBe("");
  });

  it("puts className around the label and the control together", () => {
    const html = render({ className: "max-w-sm" });
    expect(classesOf(html, "field")).toContain("max-w-sm");
    expect(classesOf(html, "select")).not.toContain("max-w-sm");
  });

  it("takes its width from what it sits in, and cuts a label that doesn't fit", () => {
    const html = render();
    expect(classesOf(html, "field")).toEqual(
      expect.arrayContaining(["w-auto", "min-w-0", "max-w-full"]),
    );
    expect(classesOf(html, "field")).not.toContain("w-full");
    expect(classesOf(html, "select")).toEqual(expect.arrayContaining(["w-full", "min-w-0"]));
    expect(classesOf(html, "select-value")).toEqual(
      expect.arrayContaining(["min-w-0", "truncate"]),
    );
  });

  it("follows the density, suits a finger, shows the focus ring and keeps its own weight", () => {
    expect(classesOf(render(), "select")).toEqual(
      expect.arrayContaining([
        "border-input",
        // A button takes the weight around it, which is medium in a setting row.
        "font-normal",
        "h-(--control-h)",
        "pointer-coarse:min-h-11",
        "outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "Select")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      const has = {
        muted: isMuted(html),
        narrow: html.includes('class="w-40"'),
        hiddenLabel: classesOf(html, "field-label").includes("sr-only"),
        disabled: attr(html, "select", "disabled") === "",
      };
      const shown = Object.entries(has).filter(([, value]) => value);
      return [label, shownOf(html), shown.map(([name]) => name)];
    });
    expect(states).toEqual([
      ["Picked", "Run a half marathon", []],
      ["Nothing picked", "Pick a goal", ["muted"]],
      ["Long label in a narrow box", "Finish the first draft of the book", ["narrow"]],
      ["Hidden label", "Monday", ["hiddenLabel"]],
      ["Disabled", "Run a half marathon", ["disabled"]],
    ]);
  });
});
