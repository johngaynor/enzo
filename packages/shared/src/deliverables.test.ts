import { describe, expect, it } from "vitest";
import { EditDeliverableSchema, NewDeliverableSchema } from "./deliverables.ts";

const REQUIRED = {
  title: "Finish a 10 km race",
  goalId: 1,
  startDate: "2027-03-01",
  dueDate: "2027-04-30",
};
const DELIVERABLE = { ...REQUIRED, notes: "The one by the river" };

function without(field: keyof typeof REQUIRED) {
  return Object.fromEntries(Object.entries(REQUIRED).filter(([name]) => name !== field));
}

describe("NewDeliverableSchema", () => {
  it.each([
    ["every field", DELIVERABLE],
    ["only what is required", REQUIRED],
    ["empty notes", { ...DELIVERABLE, notes: null }],
    ["a due date on the start date", { ...DELIVERABLE, dueDate: "2027-03-01" }],
  ])("accepts %s", (_what, input) => {
    expect(NewDeliverableSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["no title", without("title"), "title"],
    ["an empty title", { ...DELIVERABLE, title: "" }, "title"],
    ["a blank title", { ...DELIVERABLE, title: "   " }, "title"],
    ["no goal", without("goalId"), "goalId"],
    ["a goal id that isn't a whole number", { ...DELIVERABLE, goalId: 1.5 }, "goalId"],
    ["a goal id of 0", { ...DELIVERABLE, goalId: 0 }, "goalId"],
    ["no start date", without("startDate"), "startDate"],
    ["no due date", without("dueDate"), "dueDate"],
    ["a day that isn't real", { ...DELIVERABLE, startDate: "2027-02-31" }, "startDate"],
    ["a due date before the start date", { ...DELIVERABLE, dueDate: "2027-02-28" }, "dueDate"],
  ])("refuses %s", (_what, input, field) => {
    const result = NewDeliverableSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });

  it("says what is wrong with a due date before the start date", () => {
    const result = NewDeliverableSchema.safeParse({ ...DELIVERABLE, dueDate: "2027-02-28" });
    expect(result.error?.issues[0]?.message).toBe("The due date can't be before the start date");
  });
});

describe("EditDeliverableSchema", () => {
  it.each([
    ["one field, and leaves the others out", { title: "Finish a 5 km race" }],
    ["only one of the two dates", { dueDate: "2027-02-28" }],
    ["null to empty the notes", { notes: null }],
    ["nothing at all", {}],
  ])("accepts %s", (_what, input) => {
    expect(EditDeliverableSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["a blank title", { title: "   " }, "title"],
    ["a goal emptied", { goalId: null }, "goalId"],
    ["a day that isn't real", { dueDate: "2027-02-31" }, "dueDate"],
    [
      "a due date before the start date",
      { startDate: "2027-03-01", dueDate: "2027-02-28" },
      "dueDate",
    ],
  ])("refuses %s", (_what, input, field) => {
    const result = EditDeliverableSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});
