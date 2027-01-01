import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { TimeField, type TimeFieldProps } from "./TimeField.tsx";

/** An attribute of the part with this `data-slot`, or nothing when either isn't there. */
const attr = (html: string, slot: string, name: string) =>
  html
    .match(new RegExp(`<[^>]*\\sdata-slot="${slot}"[^>]*>`))?.[0]
    .match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const render = (props: Partial<TimeFieldProps> = {}) =>
  renderToStaticMarkup(
    <TimeField label="Start time" value="13:05" onValueChange={() => {}} {...props} />,
  );

describe("TimeField", () => {
  it("is the device's own time field, with the time as text and its label linked to it", () => {
    const html = render();
    expect(attr(html, "time-field", "type")).toBe("time");
    expect(attr(html, "time-field", "value")).toBe("13:05");
    expect(attr(html, "time-field", "disabled")).toBeUndefined();
    expect(attr(html, "time-field", "aria-invalid")).toBeUndefined();
    expect(attr(html, "time-field", "id")).toBeTruthy();
    expect(attr(html, "field-label", "for")).toBe(attr(html, "time-field", "id"));
    expect(html).toContain("Start time");
  });

  it("is invalid with an error, and described by it", () => {
    const html = render({ value: "", error: "Enter a start time." });
    expect(attr(html, "time-field", "aria-invalid")).toBe("true");
    expect(attr(html, "field-error", "id")).toBeTruthy();
    expect(attr(html, "time-field", "aria-describedby")).toBe(attr(html, "field-error", "id"));
    expect(html).toContain("Enter a start time.");
  });

  it("can be disabled, and puts className around the whole field", () => {
    const html = render({ disabled: true, className: "max-w-sm" });
    expect(attr(html, "time-field", "disabled")).toBe("");
    expect(attr(html, "field", "class")?.split(" ")).toContain("max-w-sm");
  });

  it("follows the density, suits a finger, shows the focus ring and has no look of the device", () => {
    expect(attr(render(), "time-field", "class")?.split(" ")).toEqual(
      expect.arrayContaining([
        "w-full",
        "h-(--control-h)",
        "appearance-none",
        "pointer-coarse:min-h-11",
        "pointer-coarse:text-base",
        "focus-visible:ring-2",
        "focus-visible:ring-ring",
      ]),
    );
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "TimeField")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      return [
        label,
        attr(html, "time-field", "value"),
        attr(html, "time-field", "aria-invalid") === "true",
        attr(html, "time-field", "disabled") === "",
      ];
    });
    expect(states).toEqual([
      ["Empty", "", false, false],
      ["Filled", "13:05", false, false],
      ["With an error", "", true, false],
      ["Disabled", "17:50", false, true],
    ]);
  });
});
