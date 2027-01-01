import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { PageHeader, PageHeaderButton } from "./PageHeader.tsx";

describe("PageHeaderButton", () => {
  const html = renderToStaticMarkup(
    <PageHeaderButton icon={<svg />} label="New conversation" onClick={() => {}} />,
  );
  const button = html.match(/^<button[^>]*class="([^"]*)"/)?.[1]?.split(" ");

  it("is a secondary button with its words from 768px wide", () => {
    expect(button).toEqual(expect.arrayContaining(["bg-secondary", "h-(--control-h)"]));
    expect(html).toMatch(/<svg><\/svg><span[^>]*>New conversation<\/span><\/button>$/);
  });

  it("is a quiet 44px icon on the phone, which a screen reader still hears by name", () => {
    expect(button).toEqual(
      expect.arrayContaining([
        "max-md:size-11",
        "max-md:px-0",
        "max-md:bg-transparent",
        "max-md:hover:bg-accent",
      ]),
    );
    expect(html).toContain('<span class="max-md:sr-only">New conversation</span>');
  });

  it("lines the last one's icon up with the content's edge on the phone, not its empty ground", () => {
    expect(button).toContain("max-md:last:-mr-3");
  });

  it("goes from 1024px wide only when it is narrowOnly", () => {
    expect(button).not.toContain("lg:hidden");
    const narrow = renderToStaticMarkup(
      <PageHeaderButton icon={<svg />} label="Past conversations" onClick={() => {}} narrowOnly />,
    );
    expect(narrow.match(/^<button[^>]*class="([^"]*)"/)?.[1]?.split(" ")).toContain("lg:hidden");
  });
});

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

  it("gives a link above the title the focus ring and a finger's target, with no underline", () => {
    const html = renderToStaticMarkup(
      <PageHeader
        title="Yesterday"
        eyebrow={
          <>
            <a href="#today">Today</a>
            <svg />
            Wed 13 Jan
          </>
        }
      />,
    );
    const line = html.match(/<div class="([^"]*)"><a href="#today">Today<\/a><svg/)?.[1];
    // React escapes the & of the class names.
    const classes = line?.replaceAll("&amp;", "&").split(" ");
    expect(classes).toEqual(
      expect.arrayContaining([
        "[&_a]:hover:text-foreground",
        "[&_a]:focus-visible:ring-2",
        "[&_a]:focus-visible:ring-ring",
        "pointer-coarse:[&_a]:inline-flex",
        "pointer-coarse:[&_a]:min-h-11",
        "[&_svg]:size-4",
        "[&_svg]:shrink-0",
      ]),
    );
    expect(line).not.toContain("underline");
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
