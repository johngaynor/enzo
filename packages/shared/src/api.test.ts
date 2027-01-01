import { describe, expect, it } from "vitest";
import { ApiErrorSchema, DaySchema } from "./api.ts";

describe("ApiErrorSchema", () => {
  it("accepts an error with and without issues", () => {
    expect(ApiErrorSchema.safeParse({ error: "No such task.", code: "not_found" }).success).toBe(
      true,
    );
    expect(
      ApiErrorSchema.safeParse({
        error: "Some of what was sent isn't valid.",
        code: "invalid_input",
        issues: [{ path: "/title", message: "Too short" }],
      }).success,
    ).toBe(true);
  });

  it("refuses an error with no code", () => {
    expect(ApiErrorSchema.safeParse({ error: "Not found" }).success).toBe(false);
  });
});

describe("DaySchema", () => {
  it("accepts YYYY-MM-DD and nothing else", () => {
    expect(DaySchema.safeParse("2027-03-10").success).toBe(true);
    expect(DaySchema.safeParse("10/03/2027").success).toBe(false);
    expect(DaySchema.safeParse("2027-3-10").success).toBe(false);
  });

  it("refuses a day that isn't on the calendar", () => {
    expect(DaySchema.safeParse("2027-02-31").success).toBe(false);
    expect(DaySchema.safeParse("2027-13-01").success).toBe(false);
    expect(DaySchema.safeParse("2028-02-29").success).toBe(true);
    expect(DaySchema.safeParse("2027-02-29").success).toBe(false);
  });
});
