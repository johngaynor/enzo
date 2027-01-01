import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { TextArea } from "./TextArea.tsx";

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

/** What is typed in the text area, which HTML keeps between its tags. */
const typedIn = (html: string) => html.match(/<textarea[^>]*>([^<]*)<\/textarea>/)?.[1];

describe("TextArea", () => {
  it.each([
    { shown: "neither", hint: undefined, error: undefined, slots: [], ids: undefined },
    {
      shown: "a hint",
      hint: "Shown on the goal's page.",
      error: undefined,
      slots: ["field-hint"],
      ids: "why-hint",
    },
    {
      shown: "an error",
      hint: undefined,
      error: "Enter a reason.",
      slots: ["field-error"],
      ids: "why-error",
    },
    {
      shown: "both",
      hint: "Shown on the goal's page.",
      error: "Enter a reason.",
      slots: ["field-hint", "field-error"],
      ids: "why-hint why-error",
    },
  ])("shows and is described by $shown, and is invalid only with an error", (row) => {
    const html = renderToStaticMarkup(
      <TextArea id="why" label="Why" hint={row.hint} error={row.error} />,
    );
    expect(slotsOf(html)).toEqual(["field", "field-label", "text-area", ...row.slots]);
    expect(textOf(html).replaceAll("&#x27;", "'")).toBe(`Why${row.hint ?? ""}${row.error ?? ""}`);
    expect(attr(html, "text-area", "aria-describedby")).toBe(row.ids);
    expect(attr(html, "text-area", "aria-invalid")).toBe(row.error && "true");
  });

  it("links the label, shown or hidden, by the caller's id or one of its own", () => {
    const own = renderToStaticMarkup(<TextArea label="Why" />);
    expect(attr(own, "text-area", "id")).toBeTruthy();
    expect(attr(own, "field-label", "for")).toBe(attr(own, "text-area", "id"));
    expect(classesOf(own, "field-label")).not.toContain("sr-only");

    const hidden = renderToStaticMarkup(<TextArea label="Why" id="goal-why" hideLabel />);
    expect(attr(hidden, "text-area", "id")).toBe("goal-why");
    expect(attr(hidden, "field-label", "for")).toBe("goal-why");
    expect(classesOf(hidden, "field-label")).toContain("sr-only");
    expect(textOf(hidden)).toBe("Why");
  });

  it("puts className around the whole field, and every other prop on the textarea", () => {
    const html = renderToStaticMarkup(
      <TextArea
        id="notes"
        label="Notes"
        hint="Shown under the title."
        className="max-w-sm"
        name="notes"
        placeholder="Add notes"
        maxLength={500}
        defaultValue="Flat course."
        disabled
        aria-describedby="more"
        aria-invalid
      />,
    );
    expect(classesOf(html, "field")).toContain("max-w-sm");
    expect(classesOf(html, "text-area")).not.toContain("max-w-sm");
    expect(attr(html, "text-area", "name")).toBe("notes");
    expect(attr(html, "text-area", "placeholder")).toBe("Add notes");
    expect(attr(html, "text-area", "maxLength")).toBe("500");
    expect(typedIn(html)).toBe("Flat course.");
    expect(attr(html, "text-area", "disabled")).toBe("");
    expect(attr(html, "text-area", "aria-describedby")).toBe("notes-hint more");
    expect(attr(html, "text-area", "aria-invalid")).toBe("true");
  });

  it("fills its width, is 3 rows unless told, grows in height only and suits a finger", () => {
    const html = renderToStaticMarkup(<TextArea label="Why" />);
    expect(attr(html, "text-area", "rows")).toBe("3");
    expect(attr(renderToStaticMarkup(<TextArea label="Why" rows={6} />), "text-area", "rows")).toBe(
      "6",
    );
    expect(classesOf(html, "field")).toContain("w-full");
    expect(classesOf(html, "text-area")).toEqual(
      expect.arrayContaining([
        "w-full",
        "resize-y",
        "pointer-coarse:min-h-11",
        "pointer-coarse:text-base",
        "outline-none",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
    // One line's height would win over `rows`.
    expect(classesOf(html, "text-area")).not.toContain("h-(--control-h)");
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "TextArea")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      const has = {
        placeholder: attr(html, "text-area", "placeholder"),
        value: typedIn(html),
        hint: tagOf(html, "field-hint"),
        error: tagOf(html, "field-error"),
        hiddenLabel: classesOf(html, "field-label").includes("sr-only"),
        disabled: attr(html, "text-area", "disabled") === "",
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
      ["Disabled", ["value", "disabled"]],
    ]);
  });
});
