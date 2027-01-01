import { readFileSync } from "node:fs";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Figure, FigureRow } from "./Figure.tsx";

const css = readFileSync(new URL("../../tokens/theme.css", import.meta.url), "utf8");

/** The text and the class names of each line in a figure, from the top down. */
function linesOf(html: string) {
  return [...html.matchAll(/<span class="([^"]*)">([^<]*)<\/span>/g)].map((match) => ({
    classes: match[1]?.split(" "),
    text: match[2],
  }));
}

describe("Figure", () => {
  it.each([
    { value: "14 of 24", shown: "14 of 24" },
    { value: 0, shown: "0" },
  ])("shows $value in semibold ink over its muted label", ({ value, shown }) => {
    const lines = linesOf(renderToStaticMarkup(<Figure value={value} label="Tasks done" />));
    expect(lines.map((line) => line.text)).toEqual([shown, "Tasks done"]);
    expect(lines[0]?.classes).toEqual(expect.arrayContaining(["font-semibold", "text-foreground"]));
    expect(lines[1]?.classes).toContain("text-muted-foreground");
  });

  it.each([
    { size: undefined, value: ["text-figure"], label: "text-xs" },
    { size: "large" as const, value: ["text-display-sm", "md:text-display"], label: "text-ui" },
  ])("takes its text sizes from the tokens when size is $size", ({ size, value, label }) => {
    const lines = linesOf(
      renderToStaticMarkup(<Figure value="14 of 24" label="Tasks done" size={size} />),
    );
    expect(lines[0]?.classes).toEqual(expect.arrayContaining(value));
    expect(lines[1]?.classes).toContain(label);
  });

  it.each([
    { token: "display", px: 56, line: 56 },
    { token: "display-sm", px: 44, line: 48 },
    { token: "figure", px: 26, line: 30 },
  ])("has a $token token of $px px on a line of $line px", ({ token, px, line }) => {
    expect(css).toContain(`--text-${token}: ${px / 16}rem;`);
    expect(css).toContain(`--text-${token}--line-height: ${line / 16}rem;`);
  });

  it("shows an eyebrow over the value, in small muted text", () => {
    const lines = linesOf(
      renderToStaticMarkup(
        <Figure value="31 of 38" label="Tasks done" eyebrow="Weekly snapshot · 4 to 10 Jan" />,
      ),
    );
    expect(lines.map((line) => line.text)).toEqual([
      "Weekly snapshot · 4 to 10 Jan",
      "31 of 38",
      "Tasks done",
    ]);
    expect(lines[0]?.classes).toEqual(expect.arrayContaining(["text-xs", "text-muted-foreground"]));
  });

  it("leaves nothing in place of an eyebrow that isn't given", () => {
    expect(renderToStaticMarkup(<Figure value="31 of 38" label="Tasks done" />)).toMatch(
      /^<div[^>]*><span[^>]*>31 of 38<\/span><span[^>]*>Tasks done<\/span><\/div>$/,
    );
  });
});

describe("FigureRow", () => {
  it("has columns of at least 132px, or one as wide as there is room for", () => {
    const html = renderToStaticMarkup(<FigureRow>figures</FigureRow>);
    expect(html).toContain("grid-cols-[repeat(auto-fit,minmax(min(--spacing(33),100%),1fr))]");
  });
});
