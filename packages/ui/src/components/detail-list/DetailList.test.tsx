import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { linkTarget } from "../../lib/titleLink.ts";
import { DetailList } from "./DetailList.tsx";

describe("DetailList", () => {
  const html = renderToStaticMarkup(
    <DetailList
      details={[
        { label: "Goal", value: <a href="#goal">Run a half marathon</a> },
        { label: "Due date", value: "Sun 14 Feb" },
      ]}
    />,
  );

  it("shows each label with its value, in order, as text or a link", () => {
    expect(html.replace(/ (class|data-slot)="[^"]*"/g, "")).toBe(
      "<dl>" +
        '<div><dt>Goal</dt><dd><a href="#goal">Run a half marathon</a></dd></div>' +
        "<div><dt>Due date</dt><dd>Sun 14 Feb</dd></div>" +
        "</dl>",
    );
  });

  it("has a hairline between the rows, a muted label that wraps, and the value at the right", () => {
    expect(html.match(/<dl [^>]*class="([^"]*)"/)?.[1]?.split(" ")).toContain("divide-y");
    expect(html.match(/<dt class="([^"]*)"/)?.[1]?.split(" ")).toEqual(
      expect.arrayContaining(["text-muted-foreground", "max-w-2/3", "wrap-break-word"]),
    );
    expect(html.match(/<dd class="([^"]*)"/)?.[1]?.split(" ")).toEqual(
      expect.arrayContaining(["text-right", "font-medium"]),
    );
  });

  it("underlines a link at all times, with the focus ring and touch height of every link", () => {
    // React escapes the & of the class names.
    const value = html.match(/<dd class="([^"]*)"/)?.[1]?.replaceAll("&amp;", "&");
    expect(value?.split(" ")).toEqual(
      expect.arrayContaining([
        ...linkTarget.split(" "),
        "[&_a]:underline",
        "[&_a]:decoration-input",
        "[&_a]:underline-offset-3",
      ]),
    );
  });
});
