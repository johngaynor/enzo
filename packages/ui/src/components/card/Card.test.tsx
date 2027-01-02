import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { linkTarget, titleLink } from "../../lib/titleLink.ts";
import { Card, CardBody, CardGrid, CardNote, CardStack, CardSubheading } from "./Card.tsx";

describe("Card", () => {
  it("shows its title as a heading, then its caption, over its content", () => {
    const html = renderToStaticMarkup(
      <Card title="Tasks" caption="2 of 6 done">
        <p>Write 800 words of chapter 3</p>
      </Card>,
    );
    expect(html).toMatch(
      /<h2[^>]*>Tasks<\/h2><div[^>]*>2 of 6 done<\/div><\/div><p>Write 800 words of chapter 3<\/p>/,
    );
  });

  it("puts the caption on the right, and lets it wrap when the two don't fit", () => {
    const html = renderToStaticMarkup(<Card title="Tasks" caption="2 of 6 done" />);
    const row = html.match(/data-slot="card-header" class="([^"]*)"/)?.[1]?.split(" ");
    expect(row).toEqual(expect.arrayContaining(["flex", "flex-wrap", "justify-between"]));
  });

  it("has no caption element when it only has a title", () => {
    const html = renderToStaticMarkup(<Card title="This week" />);
    expect(html).toContain("This week</h2>");
    expect(html).not.toContain("card-caption");
  });

  it("shows a count of zero, with or without a title", () => {
    expect(renderToStaticMarkup(<Card title="Tasks" caption={0} />)).toMatch(
      /<\/h2><div[^>]*>0<\/div>/,
    );
    expect(renderToStaticMarkup(<Card caption={0} />)).toMatch(/<div[^>]*>0<\/div>/);
  });

  it.each([undefined, null, false, ""])("has no heading row when both are %j", (nothing) => {
    const html = renderToStaticMarkup(<Card title={nothing} caption={nothing} />);
    expect(html).toMatch(/^<section[^>]*><\/section>$/);
  });

  it("puts content straight in an unpadded box when it has no title and no caption", () => {
    const html = renderToStaticMarkup(
      <Card>
        <p>Write 800 words of chapter 3</p>
      </Card>,
    );
    expect(html).toMatch(/^<section[^>]*><p>Write 800 words of chapter 3<\/p><\/section>$/);
    expect(html).not.toMatch(/[" ](md:)?p[xytblr]?-\d/);
  });

  it("shows its status after the caption, and together they stay on the right", () => {
    const html = renderToStaticMarkup(
      <Card title="Run a half marathon" caption="by 28 Mar" status={<i>On pace</i>} />,
    );
    const group = html.match(/<\/h2><div class="([^"]*)"><div[^>]*>by 28 Mar<\/div><i>On pace/);
    expect(group?.[1]?.split(" ")).toEqual(expect.arrayContaining(["flex", "flex-wrap"]));
  });

  it("has a heading row for a status alone", () => {
    const html = renderToStaticMarkup(<Card status={<i>On pace</i>} />);
    expect(html).toContain("card-header");
    expect(html).toContain("<i>On pace</i>");
  });

  it("keeps its actions at the end of the heading row, beside what wraps", () => {
    const html = renderToStaticMarkup(
      <Card
        title="Run a half marathon"
        caption="by 28 Mar"
        status={<i>On pace</i>}
        actions={<button type="button">Open</button>}
      >
        <p>To run far.</p>
      </Card>,
    );
    // The wrapping part closes before the actions, which end the row.
    expect(html).toMatch(
      /<i>On pace<\/i><\/div><\/div><div data-slot="card-actions"[^>]*><button type="button">Open<\/button><\/div><\/div><p>/,
    );
    const row = html.match(/data-slot="card-header" class="([^"]*)"/)?.[1]?.split(" ");
    expect(row).not.toContain("flex-wrap");
  });

  it("has a heading row for actions alone", () => {
    const html = renderToStaticMarkup(<Card actions={<button type="button">Open</button>} />);
    expect(html).toMatch(
      /data-slot="card-header"[^>]*><div data-slot="card-actions"[^>]*><button type="button">Open/,
    );
  });

  it("breaks a word in its title that is wider than the card", () => {
    const html = renderToStaticMarkup(<Card title="Read example.com/a-long-list-of-books" />);
    expect(html.match(/<h2 class="([^"]*)"/)?.[1]?.split(" ")).toContain("wrap-anywhere");
  });

  it("gives a link in its title the title link's look", () => {
    const html = renderToStaticMarkup(<Card title={<a href="#goal">Run a half marathon</a>} />);
    const title = html.match(/<h2 class="([^"]*)"/)?.[1] ?? "";
    expect(title.replaceAll("&amp;", "&").split(" ")).toEqual(
      expect.arrayContaining(titleLink.split(" ")),
    );
  });

  it("underlines a link in its caption at all times, with the focus ring and touch height of every link", () => {
    const html = renderToStaticMarkup(
      <Card title="Goals" caption={<a href="#goals">4 active</a>} />,
    );
    const caption = html.match(
      /data-slot="card-caption" class="([^"]*)"><a href="#goals">4 active<\/a>/,
    )?.[1];
    expect(caption?.replaceAll("&amp;", "&").split(" ")).toEqual(
      expect.arrayContaining([
        ...linkTarget.split(" "),
        "[&_a]:underline",
        "[&_a]:decoration-input",
        "[&_a]:underline-offset-3",
        "text-muted-foreground",
      ]),
    );
  });

  it("shows its footer last, under a hairline and in line with the card's padding", () => {
    const html = renderToStaticMarkup(
      <Card title="Run a half marathon" footer={<button type="button">Add deliverable</button>}>
        <p>2 of 5</p>
      </Card>,
    );
    const footer = html.match(
      /<p>2 of 5<\/p><div data-slot="card-footer" class="([^"]*)"><button type="button">Add deliverable<\/button><\/div><\/section>$/,
    );
    expect(footer?.[1]?.split(" ")).toEqual(
      expect.arrayContaining(["border-t", "px-3", "md:px-4"]),
    );
  });

  it.each([undefined, null, false, ""])("has no footer row when it is %j", (nothing) => {
    expect(renderToStaticMarkup(<Card title="Tasks" footer={nothing} />)).not.toContain(
      "card-footer",
    );
  });
});

describe("CardBody", () => {
  it("has the card's padding, with none above it right under a heading row", () => {
    const html = renderToStaticMarkup(<CardBody>Not yet frozen.</CardBody>);
    for (const name of ["px-3", "md:px-4", "pt-4", "pb-4"]) {
      expect(html).toContain(name);
    }
    // React escapes the & of the class name.
    expect(html).toContain("[[data-slot=card-header]+&amp;]:pt-0");
  });

  it("has a hairline above it only below setting rows", () => {
    const html = renderToStaticMarkup(<CardBody>Not yet frozen.</CardBody>);
    expect(html.match(/[^" ]*border[^" ]*/g)).toEqual(["[[data-slot=setting-row]~&amp;]:border-t"]);
  });
});

describe("CardNote", () => {
  it("is a muted paragraph", () => {
    expect(renderToStaticMarkup(<CardNote>A whole draft first.</CardNote>)).toMatch(
      /^<p[^>]* class="[^"]*text-muted-foreground[^"]*">A whole draft first\.<\/p>$/,
    );
  });
});

describe("CardSubheading", () => {
  it("is a small muted h3 in line with the card's padding, with no space above it under a heading row", () => {
    const html = renderToStaticMarkup(<CardSubheading>Planned</CardSubheading>);
    const look = html.match(/^<h3 data-slot="card-subheading" class="([^"]*)">Planned<\/h3>$/)?.[1];
    expect(look?.replaceAll("&amp;", "&").split(" ")).toEqual(
      expect.arrayContaining([
        "text-xs",
        "font-medium",
        "text-muted-foreground",
        "px-3",
        "md:px-4",
        "[[data-slot=card-header]+&]:pt-0",
      ]),
    );
  });
});

describe("CardGrid", () => {
  it("has columns of at least 480px, or one as wide as there is room for", () => {
    const html = renderToStaticMarkup(<CardGrid>goals</CardGrid>);
    expect(html).toContain("grid-cols-[repeat(auto-fit,minmax(min(--spacing(120),100%),1fr))]");
  });
});

describe("CardStack", () => {
  it("is a column of cards 16px apart, at most 720px wide", () => {
    const html = renderToStaticMarkup(<CardStack>settings</CardStack>);
    const stack = html.match(/^<div data-slot="card-stack" class="([^"]*)">settings<\/div>$/)?.[1];
    expect(stack?.split(" ")).toEqual(
      expect.arrayContaining(["flex", "flex-col", "gap-4", "max-w-180"]),
    );
  });
});
