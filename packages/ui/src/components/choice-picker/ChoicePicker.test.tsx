import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { ChoicePicker } from "./ChoicePicker.tsx";

const label = "What is adding to it";
const choices = ["Work", "Training", "Sleep"];

function render({ value = [], unavailable }: { value?: string[]; unavailable?: string[] } = {}) {
  const html = renderToStaticMarkup(
    <ChoicePicker
      label={label}
      choices={choices}
      value={value}
      unavailable={unavailable}
      onValueChange={() => {}}
    />,
  );
  const buttons = [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(
    ([, attributes = "", text = ""]) => ({ attributes, text, classes: classesOf(attributes) }),
  );
  return { html, group: html.match(/<div\b[^>]*role="group"[^>]*>/)?.[0] ?? "", buttons };
}

function classesOf(attributes: string): string[] {
  return attributes.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];
}

describe("ChoicePicker", () => {
  it("is a group named by the label that shows above it", () => {
    const { html, group } = render();
    const id = group.match(/aria-labelledby="([^"]+)"/)?.[1];
    const shown = html.match(new RegExp(`<span\\b([^>]*\\bid="${id}"[^>]*)>([^<]*)</span>`));

    expect(shown?.[2]).toBe(label);
    expect(classesOf(shown?.[1] ?? "")).not.toContain("sr-only");
    expect(html.indexOf(label)).toBeLessThan(html.indexOf(group));
  });

  it.each([
    { value: [] },
    { value: ["Work"] },
    { value: ["Training"] },
    { value: ["Work", "Sleep"] },
    { value: choices },
  ])("presses only $value, in the same ink for each", ({ value }) => {
    const { buttons } = render({ value });
    const pressed = buttons.filter((button) => button.attributes.includes('aria-pressed="true"'));
    const inked = buttons.filter((button) => button.classes.includes("bg-primary"));

    expect(buttons.map((button) => button.text)).toEqual(choices);
    expect(pressed.map((button) => button.text)).toEqual(value);
    expect(inked).toEqual(pressed);
    for (const { classes } of pressed) {
      expect(classes).toEqual(
        expect.arrayContaining(["bg-primary", "text-primary-foreground", "border-primary"]),
      );
      expect(classes).not.toContain("hover:bg-accent");
      expect(classes).toEqual(render({ value: choices }).buttons[0]?.classes);
    }
  });

  it("turns off only the unavailable ones, which are faded", () => {
    const { buttons } = render({ value: ["Work"], unavailable: ["Work", "Training"] });
    const disabled = buttons.filter((button) => / disabled=""/.test(button.attributes));

    expect(disabled.map((button) => button.text)).toEqual(["Work", "Training"]);
    for (const { classes } of disabled) {
      expect(classes).toContain("disabled:opacity-50");
    }
  });

  it("wraps its buttons and a long name, shows the focus ring and fits a finger", () => {
    const { group, buttons } = render();
    expect(classesOf(group)).toContain("flex-wrap");
    expect(buttons).toHaveLength(3);
    for (const { classes } of buttons) {
      expect(classes).toEqual(
        expect.arrayContaining([
          "max-w-full",
          "wrap-anywhere",
          "min-h-(--control-h)",
          "pointer-coarse:min-h-11",
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
        ]),
      );
      expect(classes).not.toContain("h-(--control-h)");
    }
  });
});
