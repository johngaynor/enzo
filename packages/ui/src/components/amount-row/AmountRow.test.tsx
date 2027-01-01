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
});
