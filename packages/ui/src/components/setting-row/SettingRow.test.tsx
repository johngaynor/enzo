import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TextField } from "../text-field/TextField.tsx";
import { SettingCount, SettingRow, SettingTime, SettingValue } from "./SettingRow.tsx";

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

describe("SettingValue", () => {
  it("keeps to one line, as high as the field beside it, which has a width of its own", () => {
    const html = renderToStaticMarkup(
      <SettingRow name="Key">
        <SettingValue>Not set</SettingValue>
        <TextField label="Key" hideLabel type="password" error="Enter the key." />
      </SettingRow>,
    );
    expect(html).toContain(">Not set</span>");
    expect(classesOf(html, "setting-value")).toEqual(
      expect.arrayContaining(["h-(--control-h)", "shrink-0", "whitespace-nowrap"]),
    );
    // Both go by what is in the row, which a string render can't work out.
    expect(classesOf(html, "setting-row-control")).toEqual(
      expect.arrayContaining([
        "has-data-[slot=setting-value]:*:data-[slot=field]:w-56",
        "has-data-[slot=field-error]:items-start",
        // Two buttons beside the field are wider than a phone.
        "has-[[data-slot=button]~[data-slot=button]]:flex-wrap",
      ]),
    );
    expect(html).toContain('data-slot="field"');
    expect(html).toContain('data-slot="field-error"');
  });
});

describe("SettingCount", () => {
  it("shows a count small and muted, and not in the type of a timestamp", () => {
    const html = renderToStaticMarkup(<SettingCount>8 in the list</SettingCount>);
    expect(html).toContain(">8 in the list</span>");
    expect(classesOf(html, "setting-count")).toEqual([
      "text-xs",
      "font-normal",
      "text-muted-foreground",
    ]);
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
