import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openTestDatabase, TEST_NOW } from "../testApp.ts";
import {
  addAnswer,
  addConversation,
  addQuestion,
  deleteConversation,
  listMessages,
} from "./conversations.ts";
import { closeDatabase, type Db } from "./open.ts";

let db: Db;
beforeEach(() => {
  db = openTestDatabase();
});
afterEach(() => {
  closeDatabase(db);
});

const ANSWER = { text: "Two are left.", source: "From: your goals", state: "finished" } as const;

describe("a saved conversation", () => {
  it("gives each question before its answer, by turn, with the source line", () => {
    const { id } = addConversation(db, TEST_NOW.toISOString());
    addQuestion(db, id, 1, "What is left?");
    // The second question was asked before the first answer ended.
    addQuestion(db, id, 2, "And today?");
    addAnswer(db, id, 2, { text: "", source: null, state: "stopped" });
    addAnswer(db, id, 1, ANSWER);

    const inTurn = (turn: number) => ({ id: expect.any(Number), conversationId: id, turn });
    expect(listMessages(db, id)).toEqual([
      { ...inTurn(1), from: "john", text: "What is left?", source: null, state: null },
      { ...inTurn(1), from: "enzo", ...ANSWER },
      { ...inTurn(2), from: "john", text: "And today?", source: null, state: null },
      { ...inTurn(2), from: "enzo", text: "", source: null, state: "stopped" },
    ]);
  });

  it("takes no answer once it is deleted", () => {
    const { id } = addConversation(db, TEST_NOW.toISOString());
    addQuestion(db, id, 1, "What is left?");
    deleteConversation(db, id);

    addAnswer(db, id, 1, ANSWER);

    expect(listMessages(db, id)).toEqual([]);
  });
});
