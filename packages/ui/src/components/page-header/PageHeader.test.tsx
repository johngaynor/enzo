import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageHeader } from "./PageHeader.tsx";

describe("PageHeader", () => {
  it("shows the title as its one h1, a small muted line above it and the actions after it", () => {
    const html = renderToStaticMarkup(
      <PageHeader title="Today" eyebrow="Thu 14 Jan" actions={<a href="#yesterday">Open</a>} />,
    );
    expect(html.match(/<h1/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*>Today<\/h1>/);

    const line = html.match(/<div class="([^"]*)">Thu 14 Jan<\/div>/);
    expect(line?.[1]).toContain("text-xs");
    expect(line?.[1]).toContain("text-muted-foreground");

    expect(html.indexOf("Thu 14 Jan")).toBeLessThan(html.indexOf("<h1"));
    expect(html.indexOf("</h1>")).toBeLessThan(html.indexOf('<a href="#yesterday">'));

    const header = html.match(/^<header[^>]*>/)?.[0];
    expect(header).toContain("flex-wrap");
    expect(header).toContain("justify-between");
  });

  it.each([
    { given: "after the actions", actions: <a href="#yesterday">Open</a> },
    { given: "without actions", actions: undefined },
  ])("shows the caption small and muted, $given", ({ actions }) => {
    const html = renderToStaticMarkup(
      <PageHeader title="Today" actions={actions} caption="Open until 12:00" />,
    );
    const caption = html.match(/<span class="([^"]*)">Open until 12:00<\/span><\/div><\/header>$/);
    expect(caption?.[1]).toContain("text-xs");
    expect(caption?.[1]).toContain("text-muted-foreground");
    expect(html.includes('<a href="#yesterday">Open</a><span')).toBe(actions !== undefined);
  });

  it.each([
    { given: "left out", props: {} },
    { given: "false", props: { eyebrow: false, actions: false, caption: false } },
  ])("leaves nothing in place of a line, actions and a caption that are $given", ({ props }) => {
    expect(renderToStaticMarkup(<PageHeader title="Settings" {...props} />)).toMatch(
      /^<header[^>]*><div[^>]*><h1[^>]*>Settings<\/h1><\/div><\/header>$/,
    );
  });
});
