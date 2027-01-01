import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { DateChangeRow } from "./DateChangeRow.tsx";

describe("DateChangeRow", () => {
  it("shows the sentence with its slip in the normal text colour, over the time in small muted mono", () => {
    const html = renderToStaticMarkup(
      <DateChangeRow
        text="Target date moved from 14 Mar to 28 Mar."
        slip="+14 days"
        time="Changed 6 Dec 2026, 19:42"
      />,
    );
    const [, sentence = "", slip = "", time = ""] =
      html.match(
        /^<li data-slot="date-change-row"[^>]*><p class="([^"]*)">Target date moved from 14 Mar to 28 Mar\. <span class="([^"]*)">\+14 days<\/span><\/p><p class="([^"]*)">Changed 6 Dec 2026, 19:42<\/p><\/li>$/,
      ) ?? [];
    expect(sentence.split(" ")).toEqual(expect.arrayContaining(["text-ui", "wrap-anywhere"]));
    // Its only colour is the normal one, whichever way the date moved.
    expect(slip.split(" ").sort()).toEqual(["font-medium", "text-foreground", "whitespace-nowrap"]);
    expect(time.split(" ")).toEqual(
      expect.arrayContaining(["font-mono", "text-xs", "text-muted-foreground"]),
    );
  });
});
