import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Note } from "./Note.tsx";

describe("Note", () => {
  it("shows its text beside an info icon that a screen reader skips", () => {
    const html = renderToStaticMarkup(<Note>Yesterday stays open until 12:00 today.</Note>);
    const [, look, icon, text] =
      html.match(/^<div data-slot="note" class="([^"]*)">(<svg.*<\/svg>)<p>(.*)<\/p><\/div>$/) ??
      [];

    expect(text).toBe("Yesterday stays open until 12:00 today.");
    expect(look?.split(" ")).toContain("bg-info-subtle");
    expect(icon).toContain('aria-hidden="true"');
    expect(icon?.match(/class="([^"]*)"/)?.[1]?.split(" ")).toContain("text-info");
  });

  it("is in the gallery", () => {
    expect(entries.map((entry) => entry.name)).toContain("Note");
  });
});
