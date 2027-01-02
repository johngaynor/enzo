import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { RatingRow } from "./RatingRow.tsx";

const label = "Stress right now, from 1 (lowest) to 5 (highest)";

function render(value: number | null, disabled?: boolean) {
  const html = renderToStaticMarkup(
    <RatingRow
      label={label}
      name="Stress"
      value={value}
      onValueChange={() => {}}
      disabled={disabled}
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

/** The classes of the pressed button, whichever it is. */
function pressedClasses(value: number) {
  return render(value).buttons[value - 1]?.classes;
}

describe("RatingRow", () => {
  it("is a group named by the label that shows above it", () => {
    const { html, group } = render(null);
    const id = group.match(/aria-labelledby="([^"]+)"/)?.[1];
    const shown = html.match(new RegExp(`<span\\b([^>]*\\bid="${id}"[^>]*)>([^<]*)</span>`));

    expect(shown?.[2]).toBe(label);
    expect(classesOf(shown?.[1] ?? "")).not.toContain("sr-only");
    expect(html.indexOf(label)).toBeLessThan(html.indexOf(group));
  });

  it("has five buttons that show their number, and say what is rated to a screen reader", () => {
    const { buttons } = render(null);
    expect(buttons.map((button) => button.text)).toEqual(["1", "2", "3", "4", "5"]);
    expect(buttons.map((button) => button.attributes.match(/aria-label="([^"]*)"/)?.[1])).toEqual([
      "Stress 1 of 5",
      "Stress 2 of 5",
      "Stress 3 of 5",
      "Stress 4 of 5",
      "Stress 5 of 5",
    ]);
  });

  it.each([
    { value: null, pressed: [] },
    { value: 1, pressed: ["1"] },
    { value: 2, pressed: ["2"] },
    { value: 3, pressed: ["3"] },
    { value: 4, pressed: ["4"] },
    { value: 5, pressed: ["5"] },
  ])("presses only the button of $value, in the same ink for each", ({ value, pressed }) => {
    const { buttons } = render(value);
    const textsWhere = (test: (button: (typeof buttons)[number]) => boolean) =>
      buttons.filter(test).map((button) => button.text);

    expect(buttons).toHaveLength(5);
    expect(textsWhere((button) => button.attributes.includes('aria-pressed="true"'))).toEqual(
      pressed,
    );
    expect(textsWhere((button) => button.classes.includes("bg-primary"))).toEqual(pressed);
    if (value !== null) {
      const classes = pressedClasses(value);
      expect(classes).toEqual(
        expect.arrayContaining(["bg-primary", "text-primary-foreground", "border-primary"]),
      );
      expect(classes).not.toContain("hover:bg-accent");
      expect(classes).toEqual(pressedClasses(1));
    }
  });

  it("fades all five when disabled and keeps the pressed one in ink, and is on unless told", () => {
    // With the space and the "=", since the class names hold the word too.
    const isOff = ({ attributes }: { attributes: string }) => attributes.includes(" disabled=");
    const { buttons } = render(4, true);

    expect(buttons.map(isOff)).toEqual([true, true, true, true, true]);
    for (const { text, attributes, classes } of buttons) {
      expect(classes).toEqual(
        expect.arrayContaining(["disabled:opacity-50", "disabled:pointer-events-none"]),
      );
      expect(attributes.includes('aria-pressed="true"')).toBe(text === "4");
      expect(classes.includes("bg-primary")).toBe(text === "4");
    }
    expect(render(4).buttons.map(isOff)).toEqual([false, false, false, false, false]);
  });

  it("shows the focus ring, fits a finger and shares a phone's width", () => {
    const { group, buttons } = render(4);
    expect(classesOf(group)).toContain("w-full");
    expect(buttons).toHaveLength(5);
    for (const { classes } of buttons) {
      expect(classes).toEqual(
        expect.arrayContaining([
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
          "pointer-coarse:min-h-11",
          "flex-1",
          "md:flex-none",
          "md:w-11",
        ]),
      );
    }
  });
});
