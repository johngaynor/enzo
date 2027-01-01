import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { LabelledText } from "./LabelledText.tsx";

describe("LabelledText", () => {
  it("shows a small muted label over the text, which wraps and isn't muted", () => {
    const html = renderToStaticMarkup(
      <LabelledText label="Why">To prove I can train for three months.</LabelledText>,
    );
    const [, label = "", text = ""] =
      html.match(
        /^<div[^>]*><p class="([^"]*)">Why<\/p><p class="([^"]*)">To prove I can train for three months\.<\/p><\/div>$/,
      ) ?? [];
    expect(label.split(" ")).toEqual(
      expect.arrayContaining(["text-xs", "font-medium", "text-muted-foreground"]),
    );
    expect(text.split(" ")).toContain("wrap-anywhere");
    expect(text).not.toContain("text-muted-foreground");
  });
});
