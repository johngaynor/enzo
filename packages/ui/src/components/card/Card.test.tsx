import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Card, CardBody } from "./Card.tsx";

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
});
