import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { FullPageMessage } from "./FullPageMessage.tsx";

const icon = <svg data-icon="wifi-off" />;

describe("FullPageMessage", () => {
  it("fills the page with the brand at the top and the message in the centre, in order", () => {
    const html = renderToStaticMarkup(
      <FullPageMessage
        icon={icon}
        title="Can't reach the Mac Studio"
        action={<button type="button">Try again</button>}
        caption="Last tried 09:41"
      >
        Nothing is shown until it connects.
      </FullPageMessage>,
    );
    // The brand comes first and sits outside the centred block.
    const [, page, brand, block, content] =
      html.match(
        /^<main\b[^>]*class="([^"]*)"[^>]*><span class="([^"]*)">Enzo<\/span><div class="([^"]*)">(.*)<\/div><\/main>$/,
      ) ?? [];
    expect(page?.split(" ")).toEqual(
      expect.arrayContaining(["min-h-dvh", "flex", "flex-col", "gap-5", "md:gap-6"]),
    );
    // Clear of the phone's status bar and home indicator.
    expect(page?.split(" ")).toEqual(
      expect.arrayContaining([
        "pt-[calc(--spacing(4)+env(safe-area-inset-top))]",
        "pb-[calc(--spacing(6)+env(safe-area-inset-bottom))]",
        "md:p-8",
        // iOS writes the time in white there, also in light mode. Fixed, since the page may scroll.
        "before:fixed",
        "before:inset-x-0",
        "before:top-0",
        "before:h-[env(safe-area-inset-top)]",
        "before:bg-status-bar",
      ]),
    );
    expect(brand?.split(" ")).toEqual(expect.arrayContaining(["text-lg", "font-semibold"]));
    expect(block?.split(" ")).toEqual(
      expect.arrayContaining(["flex-1", "items-center", "justify-center", "text-center"]),
    );
    expect(content).toMatch(
      /^<span[^>]*aria-hidden="true"[^>]*><svg data-icon="wifi-off"><\/svg><\/span><h1[^>]*>Can&#x27;t reach the Mac Studio<\/h1><p>Nothing is shown until it connects\.<\/p><button type="button">Try again<\/button><span[^>]*>Last tried 09:41<\/span>$/,
    );
  });

  it("has one h1, at the size of a card heading and not of a page title", () => {
    const html = renderToStaticMarkup(
      <FullPageMessage icon={icon} title="Can't reach the Mac Studio">
        Nothing is shown until it connects.
      </FullPageMessage>,
    );
    const titles = [...html.matchAll(/<h1 class="([^"]*)"/g)];
    expect(titles).toHaveLength(1);
    expect(titles[0]?.[1]?.split(" ")).toEqual(
      expect.arrayContaining(["text-lg", "font-semibold", "text-foreground"]),
    );
    expect(html).not.toContain("text-2xl");
  });

  it.each([
    { given: "left out", props: {} },
    { given: "false", props: { action: false, caption: false } },
  ])("leaves nothing in place of an action and a caption that are $given", ({ props }) => {
    const html = renderToStaticMarkup(
      <FullPageMessage icon={icon} title="Can't reach the Mac Studio" {...props}>
        Nothing is shown until it connects.
      </FullPageMessage>,
    );
    expect(html).toMatch(/<p>Nothing is shown until it connects\.<\/p><\/div><\/main>$/);
  });
});
