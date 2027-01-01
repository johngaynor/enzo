import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Tabs } from "./Tabs.tsx";

const options = [
  { value: "daily", label: "Daily" },
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "quarterly", label: "Quarterly" },
];

function render(value = "daily") {
  const html = renderToStaticMarkup(
    <Tabs label="Period" options={options} value={value} onValueChange={() => {}} />,
  );
  return { html, row: html.match(/^<div\b[^>]*>/)?.[0] ?? "", choices: choicesOf(html) };
}

/** Every choice in some markup: its tag's attributes, its classes and its text. */
function choicesOf(html: string) {
  return [...html.matchAll(/<button\b([^>]*)>(.*?)<\/button>/gs)].map(
    ([, attributes = "", text = ""]) => ({ attributes, text, classes: classesOf(attributes) }),
  );
}

function classesOf(attributes: string): string[] {
  return attributes.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];
}

describe("Tabs", () => {
  it("is a group whose label only a screen reader hears", () => {
    const { html, row } = render();
    expect(row).toContain('role="group"');
    expect(row).toContain('aria-label="Period"');
    expect(html.replace(/<[^>]*>/g, " ")).not.toContain("Period");
  });

  it.each(options)("shows every choice, with only $label picked", ({ value, label }) => {
    const { choices } = render(value);
    const others = options.map((option) => option.label).filter((other) => other !== label);
    const textsWhere = (test: (choice: (typeof choices)[number]) => boolean) =>
      choices.filter(test).map((choice) => choice.text);

    expect(choices.map((choice) => choice.text)).toEqual(options.map((option) => option.label));
    expect(textsWhere((choice) => choice.attributes.includes('aria-pressed="true"'))).toEqual([
      label,
    ]);
    expect(textsWhere((choice) => choice.classes.includes("bg-background"))).toEqual([label]);
    expect(textsWhere((choice) => choice.classes.includes("text-foreground"))).toEqual([label]);
    expect(textsWhere((choice) => choice.classes.includes("text-muted-foreground"))).toEqual(
      others,
    );
  });

  // Base UI's group gives the list of pressed choices, which is empty when the
  // pressed one is pressed again.
  it.each([
    { press: "another choice", pressed: ["monthly"], calls: [["monthly"]] },
    { press: "the picked choice", pressed: [], calls: [] },
  ])("tells the caller the right thing after a press on $press", ({ pressed, calls }) => {
    const onValueChange = vi.fn();
    const group = Tabs({ label: "Period", options, value: "daily", onValueChange });
    group.props.onValueChange(pressed);
    expect(onValueChange.mock.calls).toEqual(calls);
  });

  it("shows the focus ring, fits a finger and fills a phone's width with room for every label", () => {
    const { row, choices } = render();
    // Not `md:w-auto`, which a card or a screen would stretch to its full width.
    expect(classesOf(row)).toEqual(expect.arrayContaining(["w-full", "md:w-fit"]));
    expect(choices).toHaveLength(4);
    for (const { classes } of choices) {
      expect(classes).toEqual(
        expect.arrayContaining([
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
          "pointer-coarse:min-h-11",
          "flex-1",
          "md:flex-none",
        ]),
      );
      // It would let a long label lose its padding, where the row is only as wide as its choices.
      expect(classes).not.toContain("min-w-0");
    }
  });

  it("is in the gallery with two choices and with four", () => {
    const examples = entries.find((entry) => entry.name === "Tabs")?.examples ?? [];
    const shown = examples.map((example) =>
      choicesOf(renderToStaticMarkup(example.render())).map((choice) => choice.text),
    );
    expect(shown).toEqual([
      ["Dark", "Light"],
      ["Daily", "Weekly", "Monthly", "Quarterly"],
    ]);
  });
});
