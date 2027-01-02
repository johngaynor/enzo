import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AmountRow } from "./AmountRow.tsx";

const line =
  '<div data-slot="amount-row-line"[^>]*><span class="([^"]*)">4 to 10 Jan</span>' +
  '<span class="([^"]*)">41h 10m of 40h</span></div>';

describe("AmountRow", () => {
  it("shows the name and the amount on one line, both as ink, with the bar under them", () => {
    const html = renderToStaticMarkup(
      <AmountRow name="4 to 10 Jan" amount="41h 10m of 40h" bar={<hr />} />,
    );
    const [, name = "", amount = ""] =
      html.match(new RegExp(`^<li data-slot="amount-row"[^>]*>${line}<hr/></li>$`)) ?? [];
    expect(name.split(" ")).toEqual(
      expect.arrayContaining(["text-ui", "font-medium", "text-foreground"]),
    );
    expect(amount.split(" ")).toEqual(expect.arrayContaining(["text-ui", "text-foreground"]));
  });

  it("has nothing under the line without a bar", () => {
    const html = renderToStaticMarkup(<AmountRow name="4 to 10 Jan" amount="41h 10m of 40h" />);
    expect(html).toMatch(new RegExp(`^<li data-slot="amount-row"[^>]*>${line}</li>$`));
  });

  it.each([
    { what: "the bar", bar: <hr />, over: "<hr/>" },
    { what: "the line without one", bar: undefined, over: "" },
  ])("has day bars under $what", ({ bar, over }) => {
    const html = renderToStaticMarkup(
      <AmountRow name="4 to 10 Jan" amount="41h 10m of 40h" bar={bar} dayBars={<i>days</i>} />,
    );
    const days = '<div data-slot="amount-row-day-bars"[^>]*><i>days</i></div>';
    expect(html).toMatch(
      new RegExp(`^<li data-slot="amount-row"[^>]*>${line}${over}${days}</li>$`),
    );
  });

  it("has no side padding in a frozen record, whose sections have theirs", () => {
    const html = renderToStaticMarkup(<AmountRow name="4 to 10 Jan" amount="–" />);
    const classes = html.match(/^<li data-slot="amount-row" class="([^"]*)"/)?.[1];
    // React escapes the & of the class name.
    expect(classes?.replaceAll("&amp;", "&").split(" ")).toEqual(
      expect.arrayContaining(["px-3", "md:px-4", "[[data-slot=frozen-record]_&]:px-0"]),
    );
  });
});
