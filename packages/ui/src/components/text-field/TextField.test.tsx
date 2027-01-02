import { CircleAlert } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { TextField } from "./TextField.tsx";

/** The opening tag of the part with this `data-slot`, or nothing when it isn't there. */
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

describe("TextField", () => {
  it("shows the label above the field, then the hint, then the error", () => {
    const html = renderToStaticMarkup(
      <TextField label="Title" hint="Shown on Today." error="Enter a title." />,
    );
    expect(slotsOf(html)).toEqual([
      "field",
      "field-label",
      "text-field",
      "field-hint",
      "field-error",
    ]);
    expect(textOf(html)).toBe("TitleShown on Today.Enter a title.");
  });

  it("links the label to the field, by the caller's id or one of its own", () => {
    const own = renderToStaticMarkup(<TextField label="Title" />);
    expect(attr(own, "text-field", "id")).toBeTruthy();
    expect(attr(own, "field-label", "for")).toBe(attr(own, "text-field", "id"));

    const given = renderToStaticMarkup(<TextField label="Title" id="task-title" />);
    expect(attr(given, "text-field", "id")).toBe("task-title");
    expect(attr(given, "field-label", "for")).toBe("task-title");
  });

  it("has nothing under the field without a hint or an error, or with empty ones", () => {
    for (const html of [
      renderToStaticMarkup(<TextField label="Title" />),
      renderToStaticMarkup(<TextField label="Title" hint="" error="" />),
    ]) {
      expect(slotsOf(html)).toEqual(["field", "field-label", "text-field"]);
      expect(tagOf(html, "text-field")).not.toContain("aria-describedby");
      expect(tagOf(html, "text-field")).not.toContain("aria-invalid");
    }
  });

  it("keeps a hidden label for a screen reader", () => {
    const html = renderToStaticMarkup(<TextField label="New task for today" hideLabel />);
    expect(classesOf(html, "field-label")).toContain("sr-only");
    expect(textOf(html)).toBe("New task for today");
    expect(attr(html, "field-label", "for")).toBe(attr(html, "text-field", "id"));
    expect(
      classesOf(renderToStaticMarkup(<TextField label="Title" />), "field-label"),
    ).not.toContain("sr-only");
  });

  it("puts className around the whole field, and every other prop on the input", () => {
    const html = renderToStaticMarkup(
      <TextField
        label="Title"
        className="max-w-sm"
        name="title"
        placeholder="Add a task for today"
        defaultValue="Run 6 miles"
        disabled
      />,
    );
    expect(classesOf(html, "field")).toContain("max-w-sm");
    expect(classesOf(html, "text-field")).not.toContain("max-w-sm");
    expect(attr(html, "text-field", "name")).toBe("title");
    expect(attr(html, "text-field", "placeholder")).toBe("Add a task for today");
    expect(attr(html, "text-field", "value")).toBe("Run 6 miles");
    expect(attr(html, "text-field", "disabled")).toBe("");
  });

  it.each([
    { shown: "a hint", hint: "Shown on Today.", error: undefined, ids: "t-hint" },
    { shown: "an error", hint: undefined, error: "Enter a title.", ids: "t-error" },
    { shown: "both", hint: "Shown on Today.", error: "Enter a title.", ids: "t-hint t-error" },
  ])("is described by $shown, and invalid only with an error", ({ hint, error, ids }) => {
    const html = renderToStaticMarkup(<TextField id="t" label="Title" hint={hint} error={error} />);
    expect(attr(html, "text-field", "aria-describedby")).toBe(ids);
    expect(attr(html, "field-hint", "id")).toBe(hint && "t-hint");
    expect(attr(html, "field-error", "id")).toBe(error && "t-error");
    expect(attr(html, "text-field", "aria-invalid")).toBe(error && "true");
  });

  it("keeps the caller's own description and invalid mark", () => {
    const html = renderToStaticMarkup(
      <TextField
        id="t"
        label="Title"
        hint="Shown on Today."
        aria-describedby="more"
        aria-invalid
      />,
    );
    expect(attr(html, "text-field", "aria-describedby")).toBe("t-hint more");
    expect(attr(html, "text-field", "aria-invalid")).toBe("true");
  });

  it("shows an error as an icon and words in destructive, and leaves the edge as it is", () => {
    const html = renderToStaticMarkup(<TextField label="Title" error="Enter a title." />);
    const icon = renderToStaticMarkup(<CircleAlert />);
    const errorLine = html.slice(html.indexOf(tagOf(html, "field-error") ?? "no error line"));
    expect(classesOf(html, "field-error")).toContain("text-destructive");
    // An error can quote what was typed, which may be one long word, such as an address.
    expect(classesOf(html, "field-error")).toContain("wrap-anywhere");
    // The icon's shapes, whatever size, stroke or class its `<svg>` has.
    expect(errorLine).toContain(icon.slice(icon.indexOf(">")));
    expect(errorLine).toMatch(/<svg[^>]*aria-hidden="true"/);
    expect(classesOf(html, "text-field")).toContain("border-input");
    expect(attr(html, "text-field", "class")).not.toContain("destructive");
  });

  it("fills its width, follows the density, suits a finger and shows the focus ring", () => {
    const html = renderToStaticMarkup(<TextField label="Title" />);
    expect(classesOf(html, "field")).toContain("w-full");
    expect(classesOf(html, "text-field")).toEqual(
      expect.arrayContaining([
        "w-full",
        "h-(--control-h)",
        "pointer-coarse:min-h-11",
        "pointer-coarse:text-base",
        "outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
  });

  it("has a unit after a narrow input, heard with it, and an error under them both", () => {
    const html = renderToStaticMarkup(
      <TextField
        id="t"
        label="Weekly hours target"
        unit="hours a week"
        hint="Leave it empty for no target."
        error="Enter a number."
      />,
    );
    expect(slotsOf(html)).toEqual([
      "field",
      "field-label",
      "text-field-row",
      "text-field",
      "text-field-unit",
      "field-hint",
      "field-error",
    ]);
    // The row ends after the unit, so what is under it has the whole width of the field.
    expect(html).toContain('hours a week</span></div><p data-slot="field-hint"');
    expect(attr(html, "text-field-unit", "id")).toBe("t-unit");
    expect(attr(html, "text-field", "aria-describedby")).toBe("t-unit t-hint t-error");

    expect(classesOf(html, "field")).toContain("w-full");
    expect(classesOf(html, "text-field")).toEqual(
      expect.arrayContaining(["w-18", "shrink-0", "text-right"]),
    );
    expect(classesOf(html, "text-field")).not.toContain("w-full");
    expect(classesOf(html, "text-field-unit")).toContain("text-muted-foreground");
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "TextField")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      const has = {
        placeholder: attr(html, "text-field", "placeholder"),
        value: attr(html, "text-field", "value"),
        hint: tagOf(html, "field-hint"),
        error: tagOf(html, "field-error"),
        hiddenLabel: classesOf(html, "field-label").includes("sr-only"),
        unit: tagOf(html, "text-field-unit"),
        disabled: attr(html, "text-field", "disabled") === "",
      };
      const shown = Object.entries(has).filter(([, value]) => value);
      return [label, shown.map(([name]) => name)];
    });
    expect(states).toEqual([
      ["Empty", ["placeholder"]],
      ["Filled", ["value"]],
      ["With a hint", ["value", "hint"]],
      ["With an error", ["error"]],
      ["With a hint and an error", ["hint", "error"]],
      ["Hidden label", ["placeholder", "hiddenLabel"]],
      ["With a unit", ["value", "unit"]],
      ["With a unit and an error", ["value", "error", "unit"]],
      ["Disabled", ["value", "disabled"]],
    ]);
  });
});
