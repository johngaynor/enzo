import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Stepper, type StepperProps } from "./Stepper.tsx";

/** Stands in for the router's link, which the web app passes. */
function TestLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

const before = { label: "Show the day before", link: <TestLink href="#mon" id="before" /> };
const after = { label: "Show the day after", link: <TestLink href="#wed" id="after" /> };

function classesOf(attributes: string): string[] {
  return attributes.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];
}

/** The stepper's own classes, and its three parts in the order they render. */
function render(props: Partial<StepperProps> = {}) {
  const html = renderToStaticMarkup(
    <Stepper value="Tue 12 Jan" before={before} after={after} {...props} />,
  );
  const row = html.match(/^<div\b([^>]*)>/)?.[1] ?? "";
  const parts = [...html.matchAll(/<(a|button|span)\b([^>]*)>(.*?)<\/\1>/gs)].map(
    ([, element = "", attributes = "", content = ""]) => ({
      element,
      attributes,
      content,
      classes: classesOf(attributes),
      name: attributes.match(/aria-label="([^"]*)"/)?.[1],
    }),
  );
  return { row, parts };
}

describe("Stepper", () => {
  it("shows the value between the caller's two links, each named by its label", () => {
    const { parts } = render();
    expect(parts.map(({ element, name }) => [element, name])).toEqual([
      ["a", "Show the day before"],
      ["span", undefined],
      ["a", "Show the day after"],
    ]);
    const [first, value, last] = parts;
    expect(first?.attributes).toContain('href="#mon"');
    expect(first?.attributes).toContain('id="before"');
    expect(first?.content).toContain("lucide-chevron-left");
    expect(value?.content).toBe("Tue 12 Jan");
    expect(last?.attributes).toContain('href="#wed"');
    expect(last?.attributes).toContain('id="after"');
    expect(last?.content).toContain("lucide-chevron-right");
  });

  it.each([
    { side: "before", index: 0, label: before.label, props: { before: { label: before.label } } },
    { side: "after", index: 2, label: after.label, props: { after: { label: after.label } } },
  ])("disables only the step $side when it has no link", ({ index, label, props }) => {
    const { parts } = render(props);
    const step = parts[index];
    expect(step?.element).toBe("button");
    expect(step?.name).toBe(label);
    expect(step?.attributes).toMatch(/\sdisabled=""/);
    expect(step?.attributes).not.toContain("href=");
    expect(parts.filter(({ element }) => element === "a")).toHaveLength(1);
  });

  it("gives a link and a disabled step the ghost look, the focus ring and room for a finger", () => {
    const { parts } = render({ after: { label: after.label } });
    const steps = parts.filter(({ element }) => element !== "span");
    expect(steps).toHaveLength(2);
    for (const { classes } of steps) {
      expect(classes).toEqual(
        expect.arrayContaining([
          "hover:bg-accent",
          "w-(--control-h)",
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
          "pointer-coarse:min-h-11",
          "pointer-coarse:min-w-11",
        ]),
      );
    }
  });

  it("fills a phone's width with its steps at the edges, and is as wide as its parts from 768px", () => {
    const { row } = render();
    expect(row).toContain('data-slot="stepper"');
    expect(classesOf(row)).toEqual(
      expect.arrayContaining(["flex", "w-full", "justify-between", "md:w-fit"]),
    );
  });
});
