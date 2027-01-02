import { describe, expect, it } from "vitest";
import {
  AnthropicKeySchema,
  ChatEventSchema,
  ChatMessageSchema,
  ChatQuestionSchema,
  SavedChatChangeSchema,
  SavedMessageSchema,
  TokenUseSchema,
} from "./chat.ts";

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
    ["a first question", { question: "hello" }],
    ["a question after others", { conversationId: 3, question: "What is left?" }],
  ])("accepts %s", (_what, input) => {
    expect(ChatQuestionSchema.parse(input)).toStrictEqual(input);
  });

  it("drops the spaces around a question", () => {
    expect(ChatQuestionSchema.parse({ question: "  hello\n" }).question).toBe("hello");
  });

  it.each([
    ["a blank question", { question: "  " }, "question"],
    ["no question", { conversationId: 3 }, "question"],
    ["an id that no conversation has", { conversationId: 0, question: "hello" }, "conversationId"],
  ])("refuses %s", (_what, input, field) => {
    const result = ChatQuestionSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("SavedMessageSchema", () => {
  const QUESTION = { ...ASKED, id: 1, conversationId: 1, turn: 1, source: null, state: null };
  const ANSWER = { ...ANSWERED, id: 2, conversationId: 1, turn: 1, state: "finished" };

  it.each([
    ["a question", QUESTION],
    ["a finished answer", ANSWER],
    ["an answer that stopped before its first word", { ...ANSWER, text: "", state: "stopped" }],
  ])("accepts %s", (_what, input) => {
    expect(SavedMessageSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["an empty question", { ...QUESTION, text: "" }, "text"],
    ["an empty answer that is finished", { ...ANSWER, text: "" }, "text"],
    ["a question with a state", { ...QUESTION, state: "finished" }, "state"],
    ["an answer with no state", { ...ANSWER, state: null }, "state"],
  ])("refuses %s", (_what, input, field) => {
    const result = SavedMessageSchema.safeParse(input);
    expect(result.error?.issues.map((issue) => issue.path)).toEqual([[field]]);
  });
});

describe("SavedChatChangeSchema", () => {
  const CHANGE = {
    id: 1,
    conversationId: 1,
    turn: 1,
    place: 0,
    tool: "create_task",
    input: { title: "Book the physio" },
    summary: 'Add the task "Book the physio", with no day',
  };
  const DECIDED = "2027-03-10T09:00:00.000Z";

  it.each([
    ["a change that waits and was never decided", "waiting", null, true],
    ["a confirmed change with its moment", "confirmed", DECIDED, true],
    ["an undone change with its moment", "undone", DECIDED, true],
    ["a change that waits and was decided", "waiting", DECIDED, false],
    ["a cancelled change with no moment", "cancelled", null, false],
  ])("checks %s", (_what, state, decidedAt, fits) => {
    expect(SavedChatChangeSchema.safeParse({ ...CHANGE, state, decidedAt }).success).toBe(fits);
  });
});

describe("TokenUseSchema", () => {
  const USE = { id: 1, calledAt: "2027-03-10T09:00:00.000Z", model: "Made up" };

  it.each([
    ["both counts", { ...USE, tokensIn: 1200, tokensOut: 0 }, true],
    ["neither count", { ...USE, tokensIn: null, tokensOut: null }, true],
    ["one count", { ...USE, tokensIn: 1200, tokensOut: null }, false],
    ["a count below 0", { ...USE, tokensIn: -1, tokensOut: 0 }, false],
  ])("with %s is checked", (_what, input, fits) => {
    expect(TokenUseSchema.safeParse(input).success).toBe(fits);
  });
});

describe("AnthropicKeySchema", () => {
  // The route's own test has the keys that are refused.
  it.each([1, 512])("accepts a key of %i characters", (length) => {
    const key = "!~".repeat(length).slice(0, length);
    expect(AnthropicKeySchema.parse(key)).toBe(key);
  });
});

describe("ChatEventSchema", () => {
  it.each([
    ["the conversation's id and turn", { type: "conversation", id: 3, turn: 2 }],
    ["some text", { type: "text", text: "3 of 5" }],
    ["a status line", { type: "status", text: "Reading Run a half marathon" }],
    ["the finished answer", { type: "done", message: ANSWERED }],
    [
      "a finished answer with a change",
      {
        type: "done",
        message: {
          ...ANSWERED,
          changes: [{ id: 1, summary: 'Add the task "Stretch", with no day', state: "waiting" }],
        },
      },
    ],
    [
      "a finished answer with a delete",
      {
        type: "done",
        message: {
          ...ANSWERED,
          changes: [
            { id: 1, summary: 'Delete the task "Stretch"', state: "waiting", deletes: true },
          ],
        },
      },
    ],
    ["an error", { type: "error", kind: "refused", message: "The model declined." }],
  ])("accepts %s", (_what, input) => {
    expect(ChatEventSchema.parse(input)).toStrictEqual(input);
  });

  it.each([
    ["an error of an unknown kind", { type: "error", kind: "tired", message: "No." }, "kind"],
    ["a conversation with no turn", { type: "conversation", id: 3 }, "turn"],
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
