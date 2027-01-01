import { describe, expect, it } from "vitest";
import { CheckOffTaskSchema, EditTaskSchema, NewTaskSchema, ReorderTasksSchema } from "./tasks.ts";

const TASK = { title: "Run 5 km", day: "2027-03-10", deliverableId: 1 };

describe("NewTaskSchema", () => {
  it.each([
    ["every field", TASK],
    ["only a title", { title: "Run 5 km" }],
    ["no day and no deliverable", { title: "Run 5 km", day: null, deliverableId: null }],
  ])("accepts %s", (_what, input) => {
    expect(NewTaskSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["no title", { day: TASK.day }, "title"],
    ["an empty title", { ...TASK, title: "" }, "title"],
    ["a blank title", { ...TASK, title: "   " }, "title"],
    ["a day that isn't real", { ...TASK, day: "2027-02-31" }, "day"],
    ["a deliverable id sent as text", { ...TASK, deliverableId: "1" }, "deliverableId"],
  ])("refuses %s", (_what, input, field) => {
    const result = NewTaskSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("EditTaskSchema", () => {
  it.each([
    ["one field, and leaves the others out", { title: "Run 6 km" }],
    ["null to make it unplanned", { day: null }],
    ["null to take it off its deliverable", { deliverableId: null }],
    ["nothing at all", {}],
  ])("accepts %s", (_what, input) => {
    expect(EditTaskSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["a blank title", { title: "   " }, "title"],
    ["a day that isn't real", { day: "2027-02-31" }, "day"],
  ])("refuses %s", (_what, input, field) => {
    const result = EditTaskSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("CheckOffTaskSchema", () => {
  it.each([
    ["a day", { day: "2027-03-10" }],
    ["no day", {}],
    ["an empty body, as Fastify gives it", null],
    ["nothing at all", undefined],
  ])("accepts %s", (_what, input) => {
    expect(CheckOffTaskSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["a day that isn't real", { day: "2027-02-31" }],
    ["null for the day", { day: null }],
  ])("refuses %s", (_what, input) => {
    const result = CheckOffTaskSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([["day"]]);
  });
});

describe("ReorderTasksSchema", () => {
  const ORDER = { day: "2027-03-10", taskIds: [3, 1, 2] };

  it.each([
    ["a day and its tasks", ORDER],
    ["an empty list", { ...ORDER, taskIds: [] }],
  ])("accepts %s", (_what, input) => {
    expect(ReorderTasksSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["no day", { taskIds: ORDER.taskIds }, ["day"]],
    ["a day that isn't real", { ...ORDER, day: "2027-02-31" }, ["day"]],
    ["no list", { day: ORDER.day }, ["taskIds"]],
    ["id 0", { ...ORDER, taskIds: [3, 0] }, ["taskIds", 1]],
    ["the same id twice", { ...ORDER, taskIds: [3, 1, 3] }, ["taskIds"]],
  ])("refuses %s", (_what, input, path) => {
    const result = ReorderTasksSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([path]);
  });
});
