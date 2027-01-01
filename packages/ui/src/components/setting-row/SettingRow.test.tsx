import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SettingRow, SettingTime } from "./SettingRow.tsx";

/** The classes of the part with this `data-slot`, or undefined when the part isn't there. */
function classesOf(html: string, slot: string) {
  return html.match(new RegExp(`data-slot="${slot}" class="([^"]*)"`))?.[1]?.split(" ");
}

describe("SettingRow", () => {
  it("shows the name, its muted caption and the control, under a hairline of its own", () => {
    const html = renderToStaticMarkup(
      <SettingRow name="Export" caption="Everything in Enzo as one JSON file.">
        <button type="button">Export data</button>
      </SettingRow>,
    );
    expect(html.replace(/<[^>]*>/g, "|").match(/[^|]+/g)).toEqual([
      "Export",
      "Everything in Enzo as one JSON file.",
      "Export data",
    ]);
    expect(html).toMatch(/^<div data-slot="setting-row"/);
    expect(classesOf(html, "setting-row")).toEqual(
      expect.arrayContaining(["border-t", "justify-between"]),
    );
    expect(classesOf(html, "setting-row-name")).toContain("font-medium");
    expect(classesOf(html, "setting-row-caption")).toEqual(
      expect.arrayContaining(["text-xs", "text-muted-foreground"]),
    );
    // A value in plain text has no weight of its own.
    expect(classesOf(html, "setting-row-control")).toContain("font-medium");
  });

  it.each([undefined, false, ""])("leaves no empty line when the caption is %j", (caption) => {
    const html = renderToStaticMarkup(
      <SettingRow name="Last backup" caption={caption}>
        Thu 14 Jan, 02:00
      </SettingRow>,
    );
    expect(html).toContain("Last backup");
    expect(html).not.toContain("setting-row-caption");
  });

  it("wraps a long text, and puts the control below it when the two don't fit", () => {
    const html = renderToStaticMarkup(<SettingRow name="Connection">Connected</SettingRow>);
    expect(classesOf(html, "setting-row")).toContain("flex-wrap");
    expect(classesOf(html, "setting-row-text")).toEqual(
      expect.arrayContaining(["min-w-0", "grow", "basis-65", "wrap-anywhere"]),
    );
  });
});

describe("SettingTime", () => {
  it("shows a moment small and muted, in the type of a timestamp", () => {
    const html = renderToStaticMarkup(<SettingTime>Last backup Thu 14 Jan, 02:00</SettingTime>);
    expect(html).toContain(">Last backup Thu 14 Jan, 02:00</span>");
    expect(classesOf(html, "setting-time")).toEqual(
      expect.arrayContaining(["font-mono", "text-xs", "font-normal", "text-muted-foreground"]),
    );
  });
});
