import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { SectionNav, type SectionNavItem } from "./SectionNav.tsx";

/** Stands in for the router's link, which the web app passes. */
function TestLink({ href, children, ...props }: ComponentProps<"a">) {
  return (
    <a href={href} {...props}>
      {children}
    </a>
  );
}

const labels = [
  "Overview",
  "Month-end",
  "Transactions",
  "Import",
  "Spending",
  "Accounts",
  "Categories",
  "Targets",
];

/** Eight items, the most that the row takes. */
const items: SectionNavItem[] = labels.map((label) => {
  const id = label.toLowerCase();
  return {
    id,
    label,
    link: <TestLink href={`#${id}`} className={`from-caller-${id}`} data-caller={id} />,
  };
});

function render(current?: string) {
  const html = renderToStaticMarkup(<SectionNav label="Finance" items={items} current={current} />);
  return { row: html.match(/^<nav\b[^>]*>/)?.[0] ?? "", links: linksOf(html) };
}

/** Every link in some markup: its tag's attributes, its classes and its content. */
function linksOf(html: string) {
  return [...html.matchAll(/<a\b([^>]*)>(.*?)<\/a>/gs)].map(
    ([, attributes = "", content = ""]) => ({
      attributes,
      content,
      classes: classesOf(attributes),
    }),
  );
}

function classesOf(attributes: string): string[] {
  return attributes.match(/class="([^"]*)"/)?.[1]?.split(" ") ?? [];
}

describe("SectionNav", () => {
  it("is a named nav that holds each item as the caller's own link with its label", () => {
    const { row, links } = render();
    expect(row).toContain('aria-label="Finance"');
    expect(links.map((link) => link.content)).toEqual(labels);
    for (const [index, { attributes, classes }] of links.entries()) {
      const id = items[index]?.id;
      expect(attributes).toContain(`href="#${id}"`);
      expect(attributes).toContain(`data-caller="${id}"`);
      expect(classes).toContain(`from-caller-${id}`);
    }
  });

  it.each<{ name: string; current: string | undefined; marked: string[] }>([
    { name: "the current item", current: "month-end", marked: ["Month-end"] },
    { name: "none without a current item", current: undefined, marked: [] },
  ])("marks $name", ({ current, marked }) => {
    const { links } = render(current);
    const labelsWhere = (test: (link: (typeof links)[number]) => boolean) =>
      links.filter(test).map((link) => link.content);

    expect(labelsWhere((link) => link.attributes.includes('aria-current="page"'))).toEqual(marked);
    for (const name of ["bg-background", "text-foreground", "shadow-ring"]) {
      expect(labelsWhere((link) => link.classes.includes(name))).toEqual(marked);
    }
    expect(labelsWhere((link) => link.classes.includes("text-muted-foreground"))).toEqual(
      labels.filter((label) => !marked.includes(label)),
    );
  });

  it("keeps eight links on one line, each as wide as its text, and scrolls inside itself", () => {
    const { row, links } = render();
    expect(classesOf(row)).toEqual(
      expect.arrayContaining(["flex", "w-fit", "max-w-full", "overflow-x-auto"]),
    );
    expect(classesOf(row)).not.toContain("flex-wrap");
    expect(links).toHaveLength(8);
    for (const { classes } of links) {
      expect(classes).toEqual(expect.arrayContaining(["shrink-0", "whitespace-nowrap"]));
      expect(classes).not.toContain("flex-1");
      expect(classes).not.toContain("min-w-0");
    }
  });

  it("lets every link be reached by Tab, show the focus ring inside itself and fit a finger", () => {
    const { links } = render();
    expect(links).toHaveLength(8);
    for (const { attributes, classes } of links) {
      expect(attributes).toContain("href=");
      expect(attributes).not.toMatch(/tabindex/i);
      expect(classes).toEqual(
        expect.arrayContaining([
          "focus-visible:ring-2",
          "focus-visible:ring-ring",
          // The row scrolls, so it would cut off a ring outside the link.
          "focus-visible:ring-inset",
          "pointer-coarse:min-h-11",
        ]),
      );
    }
  });

  it("is in the gallery with three links and with eight", () => {
    const examples = entries.find((entry) => entry.name === "SectionNav")?.examples ?? [];
    const shown = examples.map((example) =>
      linksOf(renderToStaticMarkup(example.render())).map((link) => link.content),
    );
    expect(shown).toEqual([["Overview", "Month-end", "Transactions"], labels]);
  });
});
