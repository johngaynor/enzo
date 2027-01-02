import { describe, expect, it } from "vitest";
import { SetMonthlyLimitSchema, SetSettingSchema } from "./settings.ts";

describe("SetMonthlyLimitSchema", () => {
  it.each([
    ["off", "off"],
    ["5", "5"],
    ["0.01", "0.01"],
    ["5.00", "5"],
    ["0.50", "0.5"],
    ["05.25", "5.25"],
    ["100", "100"],
    ["10.0", "10"],
    ["123456789012345678901234567890", "123456789012345678901234567890"],
  ])("takes '%s' as '%s'", (value, plain) => {
    expect(SetMonthlyLimitSchema.parse({ value })).toStrictEqual({ value: plain });
  });

  it.each(["", "on", "0", "0.00", "-1", "0.001", "1,5", ".5", "5.", "1e3", "$5", " 5", "5\n", 5])(
    "refuses %j",
    (value) => {
      const result = SetMonthlyLimitSchema.safeParse({ value });
      expect(result.error?.issues.map((issue) => issue.path)).toEqual([["value"]]);
    },
  );
});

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
