import { describe, expect, it } from "vitest";
import { EditGoalSchema, NewGoalSchema } from "./goals.ts";

const GOAL = { title: "Run a marathon", why: "To feel strong", targetDate: "2027-10-17" };

describe("NewGoalSchema", () => {
  it.each([
    ["every field", GOAL, GOAL],
    [
      "only what is required",
      { title: "Run a marathon", targetDate: "2027-10-17" },
      { title: "Run a marathon", targetDate: "2027-10-17" },
    ],
    ["an empty why", { ...GOAL, why: null }, { ...GOAL, why: null }],
    ["a title with spaces around it", { ...GOAL, title: "  Run a marathon " }, GOAL],
  ])("accepts %s", (_what, input, result) => {
    expect(NewGoalSchema.parse(input)).toStrictEqual(result);
  });

  it.each([
    ["no title", { targetDate: GOAL.targetDate }, "title"],
    ["an empty title", { ...GOAL, title: "" }, "title"],
    ["a blank title", { ...GOAL, title: "   " }, "title"],
    ["no target date", { title: GOAL.title }, "targetDate"],
    ["a day that isn't real", { ...GOAL, targetDate: "2027-02-31" }, "targetDate"],
  ])("refuses %s", (_what, input, field) => {
    const result = NewGoalSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("EditGoalSchema", () => {
  it.each([
    ["one field, and leaves the others out", { title: "Run a half marathon" }],
    ["null to empty the why", { why: null }],
    ["nothing at all", {}],
  ])("accepts %s", (_what, input) => {
    expect(EditGoalSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["a blank title", { title: "   " }, "title"],
    ["a target date emptied", { targetDate: null }, "targetDate"],
    ["a day that isn't real", { targetDate: "2027-02-31" }, "targetDate"],
  ])("refuses %s", (_what, input, field) => {
    const result = EditGoalSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});
