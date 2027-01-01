import type { SavedMessage } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { earlierTurns, nextTurn } from "./conversations.ts";

const question = (turn: number): SavedMessage => ({
  id: turn * 2 - 1,
  conversationId: 1,
  turn,
  from: "john",
  text: `Question ${turn}`,
  source: null,
  state: null,
});
const answer = (turn: number, more: Partial<SavedMessage> = {}): SavedMessage => ({
  ...question(turn),
  id: turn * 2,
  from: "enzo",
  text: `Answer ${turn}`,
  state: "finished",
  ...more,
});
const turns = (count: number) =>
  Array.from({ length: count }, (_, index) => [question(index + 1), answer(index + 1)]).flat();

describe("nextTurn", () => {
  it.each([
    ["the first of a new conversation", [], 1],
    ["the one after a turn with no answer", [question(1)], 2],
    ["the last that fits", turns(39), 40],
  ])("is %s", (_what, messages, turn) => {
    expect(nextTurn(messages)).toBe(turn);
  });

  it("is refused after 40", () => {
    expect(() => nextTurn(turns(40))).toThrow(
      expect.objectContaining({
        statusCode: 409,
        code: "conversation_full",
        message:
          "This conversation has reached its limit of 40 questions. Start a new one to go on.",
      }),
    );
  });
});

describe("earlierTurns", () => {
  const NOTE = "(This answer was not finished.)";

  it.each<[string, SavedMessage[], string]>([
    ["finished", [answer(1)], "Answer 1"],
    ["stopped", [answer(1, { state: "stopped" })], `Answer 1\n\n${NOTE}`],
    ["failed", [answer(1, { state: "failed" })], `Answer 1\n\n${NOTE}`],
    ["empty", [answer(1, { state: "failed", text: "" })], NOTE],
    ["missing", [], NOTE],
  ])("gives every turn when an answer is %s", (_what, first, text) => {
    expect(earlierTurns([question(1), ...first, question(2), answer(2)])).toEqual([
      { from: "john", text: "Question 1" },
      { from: "enzo", text },
      { from: "john", text: "Question 2" },
      { from: "enzo", text: "Answer 2" },
    ]);
  });
});
