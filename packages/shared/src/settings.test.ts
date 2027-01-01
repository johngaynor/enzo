import { describe, expect, it } from "vitest";
import { SetSettingSchema } from "./settings.ts";

describe("SetSettingSchema", () => {
  it.each([
    ["some text", { value: "monday" }],
    ["empty text", { value: "" }],
  ])("accepts %s", (_what, input) => {
    expect(SetSettingSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["no value", {}],
    ["a value that isn't text", { value: 1 }],
  ])("refuses %s", (_what, input) => {
    const result = SetSettingSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["value"]]);
  });
});
