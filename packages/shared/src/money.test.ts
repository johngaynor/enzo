import { describe, expect, it } from "vitest";
import { dollarsText } from "./money.ts";

describe("dollarsText", () => {
  it.each([
    [0, "$0.00"],
    [0.004, "Less than $0.01"],
    [0.006, "$0.01"],
    [1.24, "$1.24"],
    [12, "$12.00"],
  ])("writes %d as %s", (dollars, text) => {
    expect(dollarsText(dollars)).toBe(text);
  });
});
