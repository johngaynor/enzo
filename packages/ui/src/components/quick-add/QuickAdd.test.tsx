import { Plus } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { QuickAdd, type QuickAddProps } from "./QuickAdd.tsx";

/** The opening tag of the part with this `data-slot`, or nothing when it isn't there. */
const tagOf = (html: string, slot: string) =>
  html.match(new RegExp(`<[^>]*\\sdata-slot="${slot}"[^>]*>`))?.[0];

/** An attribute of that part, or nothing when the part or the attribute isn't there. */
const attr = (html: string, slot: string, name: string) =>
  tagOf(html, slot)?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const classesOf = (html: string, slot: string) => attr(html, slot, "class")?.split(" ") ?? [];

const show = (props: Partial<QuickAddProps> = {}) =>
  renderToStaticMarkup(
    <QuickAdd
      label="New task for today"
      placeholder="Add a task for today"
      submitLabel="Add task"
      value=""
      onValueChange={() => {}}
      onSubmit={() => {}}
      {...props}
    />,
  );

describe("QuickAdd", () => {
  it("names the field for a screen reader only, and shows the placeholder", () => {
    const html = show();
    expect(html).toContain(">New task for today</label>");
    expect(classesOf(html, "field-label")).toContain("sr-only");
    expect(attr(html, "text-field", "placeholder")).toBe("Add a task for today");
  });

  it("has a primary button that submits, with a plus", () => {
    const html = show();
    const icon = renderToStaticMarkup(<Plus />);
    const button = html.slice(html.indexOf(tagOf(html, "button") ?? "no button"));
    expect(attr(html, "button", "type")).toBe("submit");
    expect(classesOf(html, "button")).toContain("bg-primary");
    // The icon's shapes, whatever size, stroke or class its `<svg>` has.
    expect(button).toContain(icon.slice(icon.indexOf(">")));
    expect(button).toContain("Add task");
  });

  it("keeps both on one line, level at the top, where an error shows under the field", () => {
    const html = show({ error: "Enter a title." });
    expect(classesOf(html, "quick-add")).toEqual(
      expect.arrayContaining(["flex", "items-start", "gap-2"]),
    );
    expect(classesOf(html, "quick-add")).not.toContain("flex-wrap");
    expect(classesOf(html, "field")).toEqual(expect.arrayContaining(["min-w-0", "flex-1"]));
    expect(classesOf(html, "button")).toContain("shrink-0");
  });

  it("has room for controls between the two, which wrap under the field on the phone", () => {
    const html = show({ controls: <i data-slot="control" /> });
    const order = ["text-field", "quick-add-controls", "control", "button"];
    const places = order.map((slot) => html.indexOf(tagOf(html, slot) ?? "not there"));
    expect(places).not.toContain(-1);
    expect(places).toEqual(places.toSorted((a, b) => a - b));
    expect(classesOf(html, "quick-add")).toContain("flex-wrap");
    expect(classesOf(html, "field")).toEqual(
      expect.arrayContaining(["grow", "basis-full", "md:basis-44"]),
    );
    expect(classesOf(html, "field")).not.toContain("flex-1");
    // Each control is an item of the form's own row. On the phone it starts from the width of its
    // content, and from `md` from the field's own basis, so that they share the line equally.
    // One that doesn't fit wraps, where a basis of 0 would cut its text off.
    expect(classesOf(html, "quick-add-controls")).toEqual([
      "contents",
      "*:w-auto",
      "*:grow",
      "md:*:basis-44",
    ]);
    expect(tagOf(show(), "quick-add-controls")).toBeUndefined();
  });

  it("can have a secondary button, for a screen whose primary one is another", () => {
    const classes = classesOf(show({ submitVariant: "secondary" }), "button");
    expect(classes).toContain("bg-secondary");
    expect(classes).not.toContain("bg-primary");
  });

  it("disables only the button while pending", () => {
    const html = show({ pending: true });
    expect(attr(html, "button", "disabled")).toBe("");
    expect(attr(html, "text-field", "disabled")).toBeUndefined();
    expect(attr(show(), "button", "disabled")).toBeUndefined();
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "QuickAdd")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      return {
        label,
        filled: Boolean(attr(html, "text-field", "value")),
        error: tagOf(html, "field-error") !== undefined,
        pending: attr(html, "button", "disabled") === "",
      };
    });
    expect(states).toEqual([
      { label: "Empty", filled: false, error: false, pending: false },
      { label: "With an error", filled: false, error: true, pending: false },
      { label: "While saving", filled: true, error: false, pending: true },
      { label: "With a choice of day", filled: false, error: false, pending: false },
    ]);
  });
});
