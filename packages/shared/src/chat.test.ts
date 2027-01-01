import { describe, expect, it } from "vitest";
import { ChatEventSchema, ChatMessageSchema, ChatQuestionSchema } from "./chat.ts";

const ASKED = { from: "john", text: "How close am I to the half marathon?" };
const ANSWERED = {
  from: "enzo",
  text: "3 of 5 deliverables are finished.",
  source: "From: your goals",
};

describe("ChatMessageSchema", () => {
  it.each([
    ["John's", ASKED],
    ["Enzo's, and keeps its source line", ANSWERED],
    ["Enzo's with no source line", { from: "enzo", text: "Two are left." }],
  ])("accepts a message that is %s", (_what, input) => {
    expect(ChatMessageSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["empty text", { ...ASKED, text: "" }, "text"],
    ["no text", { from: "john" }, "text"],
    ["a sender that is neither", { ...ASKED, from: "system" }, "from"],
    ["a source line that isn't text", { ...ANSWERED, source: 3 }, "source"],
  ])("refuses %s", (_what, input, field) => {
    const result = ChatMessageSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("ChatQuestionSchema", () => {
  it.each([
    ["a first question", { conversation: [], question: "hello" }],
    ["a question after others", { conversation: [ASKED, ANSWERED], question: "What is left?" }],
  ])("accepts %s", (_what, input) => {
    expect(ChatQuestionSchema.parse(input)).toStrictEqual(input);
  });

  it("drops the spaces around a question", () => {
    const sent = { conversation: [], question: "  hello\n" };
    expect(ChatQuestionSchema.parse(sent).question).toBe("hello");
  });

  it.each([
    ["a blank question", { conversation: [], question: "  " }, ["question"]],
    ["no question", { conversation: [] }, ["question"]],
    ["no conversation", { question: "hello" }, ["conversation"]],
    [
      "a bad message in the conversation",
      { conversation: [ASKED, { from: "enzo", text: "" }], question: "hello" },
      ["conversation", 1, "text"],
    ],
  ])("refuses %s", (_what, input, path) => {
    const result = ChatQuestionSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([path]);
  });
});

describe("ChatEventSchema", () => {
  it.each([
    ["some text", { type: "text", text: "3 of 5" }],
    ["a status line", { type: "status", text: "Reading Run a half marathon" }],
    ["the finished answer", { type: "done", message: ANSWERED }],
    ["an error", { type: "error", kind: "refused", message: "The model declined." }],
  ])("accepts %s", (_what, input) => {
    expect(ChatEventSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["an error of an unknown kind", { type: "error", kind: "tired", message: "No." }, "kind"],
    ["an event of an unknown type", { type: "thought", text: "Hm." }, "type"],
    [
      "a finished answer from John",
      { type: "done", message: { from: "john", text: "Hi" } },
      "message",
    ],
  ])("refuses %s", (_what, input, field) => {
    const result = ChatEventSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path[0])).toEqual([field]);
  });
});
