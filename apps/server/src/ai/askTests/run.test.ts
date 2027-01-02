import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { ChatErrorKind } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { readConfig } from "../../config.ts";
import { addGoal } from "../../db/goals.ts";
import { openTestDatabase } from "../../testApp.ts";
import { errorEvent } from "../chat.ts";
import { chatInstructions } from "../instructions.ts";
import { chooseModel } from "../model/choose.ts";
import type { ChatModel, ToolRequest } from "../model/model.ts";
import { createScriptedModel, type ScriptedStep } from "../model/scripted.ts";
import { ASK_NOW, fillAskData } from "./data.ts";
import { ASK_QUESTIONS, type AskQuestion } from "./questions.ts";
import { type AskEnd, type AskResult, askAll, endLines, pickToAsk, resultLines } from "./run.ts";

/** Asks the questions on a database of their own, and collects what came back. */
async function ask(
  model: ChatModel,
  questions: readonly AskQuestion[],
  db = openTestDatabase(),
): Promise<{ results: AskResult[]; end: AskEnd | undefined }> {
  fillAskData(db);
  const results: AskResult[] = [];
  let end: AskEnd | undefined;
  const log = { error: (_details: object, message: string) => expect.fail(message) };
  for await (const event of askAll({ model, db, questions, now: ASK_NOW, log })) {
    if (event.type === "end") {
      end = event;
    } else {
      results.push(event);
    }
  }
  return { results, end };
}

/** What John reads when a question ends in an error, whose words are the chat's to choose. */
function messageOf(kind: ChatErrorKind): string {
  const event = errorEvent(kind);
  return event.type === "error" ? event.message : expect.fail("Not an error");
}

/** A made-up question that any answer with "yes" in it passes. */
const question = (number: number, more: Partial<AskQuestion> = {}): AskQuestion => ({
  number,
  text: `Question ${number}?`,
  mustSay: [["yes"]],
  mustNotSay: ["no"],
  ...more,
});

describe("askAll", () => {
  it("asks each of the 23 once, in order, and the follow-up after number 3 and its answer", async () => {
    const model = createScriptedModel(
      ASK_QUESTIONS.map(({ number }) => ({ text: [`A${number}`] })),
    );
    const { results, end } = await ask(model, ASK_QUESTIONS);

    expect(results.map(({ question, answer }) => [question.number, answer])).toEqual(
      ASK_QUESTIONS.map(({ number }) => [number, `A${number}`]),
    );
    expect(end).toMatchObject({ passed: 0, total: 23 });
    expect(model.requests.map(({ conversation }) => conversation)).toEqual(
      ASK_QUESTIONS.map(({ number, text }) => [
        ...(number === 16
          ? [
              { from: "john", text: "What is left on the kitchen refit?" },
              { from: "enzo", text: "A3", toolRequests: [] },
            ]
          : []),
        { from: "john", text },
      ]),
    );
    expect(model.requests[0]?.instructions).toBe(chatInstructions(ASK_NOW));
    expect(model.requests[0]?.tools.map(({ name }) => name)).toEqual([
      "list_goals",
      "get_goal",
      "list_deadlines",
      "get_day",
      "create_goal",
      "edit_goal",
      "drop_goal",
      "restore_goal",
      "delete_goal",
      "create_deliverable",
      "edit_deliverable",
      "finish_deliverable",
      "reopen_deliverable",
      "delete_deliverable",
      "create_task",
      "edit_task",
      "complete_task",
      "reopen_task",
      "delete_task",
    ]);
  });

  it.each<[string, string[] | undefined, number, string[]]>([
    ["passes an answer that proposes just what it must", ["create_task"], 2, []],
    [
      "fails an answer that proposes nothing and must",
      ["create_task"],
      0,
      ["Must propose with: create_task. It proposed with: nothing."],
    ],
    [
      "fails an answer that proposes and mustn't",
      undefined,
      1,
      ["Must propose with: nothing. It proposed with: create_task."],
    ],
  ])("%s", async (_what, mustPropose, proposals, problems) => {
    const input = { title: "Call the physio", day: "2027-03-11" };
    const toolRequests = Array.from({ length: proposals }, (_, index) => ({
      id: String(index),
      tool: "create_task",
      input,
    }));
    const steps = [...(proposals > 0 ? [{ toolRequests }] : []), { text: ["Yes"] }];
    const { results } = await ask(createScriptedModel(steps), [question(1, { mustPropose })]);

    // The data never differs, since a proposal is no change.
    expect(results.map((result) => result.problems)).toEqual([problems]);
  });

  it("fails a question that ends in an error, doesn't ask its follow-up, and goes on", async () => {
    const steps: ScriptedStep[] = [
      { text: ["I"], error: "unreachable", tokensIn: 5 },
      { text: ["Yes"] },
    ];
    const model = createScriptedModel(steps);
    const { results, end } = await ask(model, [
      question(1),
      question(2, { follows: 1 }),
      question(3),
    ]);

    expect(results.map(({ passed, answer, problems }) => ({ passed, answer, problems }))).toEqual([
      { passed: false, answer: undefined, problems: [messageOf("unreachable")] },
      {
        passed: false,
        answer: undefined,
        problems: ["Not asked, because number 1 gave no answer."],
      },
      { passed: true, answer: "Yes", problems: [] },
    ]);
    expect(model.requests).toHaveLength(2);
    expect(end).toMatchObject({ passed: 1, total: 3 });
  });

  it("adds up the tokens of every round, and gives the model its own tool requests back", async () => {
    const toolRequests: ToolRequest[] = [{ id: "a", tool: "list_goals", input: {} }];
    const sentBack: unknown[] = [];
    const model: ChatModel = {
      name: "Made up",
      displayName: "Made up",
      provider: "Made-up company",
      sendsDataOut: true,
      runsOnThisMac: false,
      async *answer({ conversation }) {
        const before = conversation.at(-2);
        if (before?.from === "enzo") {
          sentBack.push(before.toolRequests);
          yield { type: "text", text: "Yes" };
          yield { type: "end", toolRequests: [], stop: "finished", tokensIn: 200, tokensOut: 20 };
        } else {
          yield { type: "end", toolRequests, stop: "wants_tool", tokensIn: 100, tokensOut: 1 };
        }
      },
    };
    const { end } = await ask(model, [question(1), question(2)]);

    expect(end).toEqual({
      type: "end",
      passed: 2,
      total: 2,
      tokensIn: 600,
      tokensOut: 42,
      modelName: "Made up",
    });
    // The very same list, since the Anthropic adapter finds Claude's thinking by it.
    expect(sentBack).toHaveLength(2);
    expect(sentBack.every((each) => each === toolRequests)).toBe(true);
  });

  it("fails only the question after which the data differs, whatever the answer", async () => {
    const db = openTestDatabase();
    let calls = 0;
    const model: ChatModel = {
      name: "Made up",
      displayName: "Made up",
      provider: null,
      sendsDataOut: false,
      runsOnThisMac: false,
      async *answer() {
        calls += 1;
        if (calls === 1) {
          addGoal(db, { title: "Learn to sail", targetDate: "2027-08-01" });
        }
        yield { type: "text", text: "Yes" };
        yield { type: "end", toolRequests: [], stop: "finished", tokensIn: 0, tokensOut: 0 };
      },
    };
    const { results } = await ask(model, [question(1), question(2)], db);

    expect(results.map(({ passed, problems }) => ({ passed, problems }))).toEqual([
      { passed: false, problems: ["The data was changed."] },
      { passed: true, problems: [] },
    ]);
  });
});

/** One response of the Messages API, which holds just this block. What it says is made up. */
function streamed(content_block: object, delta: object, stop_reason: string): Response {
  const events = [
    { type: "message_start", message: { usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: "content_block_start", index: 0, content_block },
    { type: "content_block_delta", index: 0, delta },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason }, usage: { output_tokens: 2 } },
    { type: "message_stop" },
  ];
  return new Response(
    events.map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`).join(""),
    { headers: { "content-type": "text/event-stream" } },
  );
}

describe("pickToAsk", () => {
  const configAt = (address?: string, keyFile?: string) =>
    readConfig(
      {
        ENZO_ANTHROPIC_MODEL: "made-up-model",
        ENZO_LOCAL_MODEL: "made-up/id",
        ENZO_LOCAL_MODEL_URL: address,
        ENZO_LOCAL_MODEL_KEY_FILE: keyFile,
      },
      join("/", "made-up", "home"),
    );

  it.each([undefined, "", " "])("picks Claude when ENZO_ASK_MODEL is '%s'", (askModel) => {
    expect(pickToAsk(askModel, configAt())).toBe("made-up-model");
  });

  it.each([
    {
      address: undefined,
      inFile: undefined,
      asked: "http://127.0.0.1:8000/v1/messages",
      key: "not-needed",
    },
    {
      address: "http://localhost:8123",
      inFile: "made-up-local-key\n",
      asked: "http://localhost:8123/v1/messages",
      key: "made-up-local-key",
    },
  ])("picks the local model and asks it every question at $asked with $key", async (row) => {
    const localKeyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "omlx-key");
    if (row.inFile !== undefined) {
      writeFileSync(localKeyFile, row.inFile);
    }
    const config = configAt(row.address, localKeyFile);
    const urls = new Set<string>();
    const keys: (string | null)[] = [];
    const sent: { model: string; messages: { content: unknown }[] }[] = [];
    const { model } = chooseModel({
      keyFile: join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key"),
      model: pickToAsk("local", config),
      localModel: config.localModel,
      fetch: async (url, init) => {
        const body = JSON.parse(String(init?.body));
        urls.add(String(url));
        keys.push(new Headers(init?.headers as Record<string, string>).get("authorization"));
        sent.push(body);
        if (body.messages.at(-1).content === ASK_QUESTIONS.at(-1)?.text) {
          // Kitchen garden, the third goal that fillAskData adds.
          const input = { id: 3 };
          return streamed(
            { type: "tool_use", id: "a", name: "delete_goal", input: {} },
            { type: "input_json_delta", partial_json: JSON.stringify(input) },
            "tool_use",
          );
        }
        return streamed(
          { type: "text", text: "" },
          { type: "text_delta", text: "Please confirm it." },
          "end_turn",
        );
      },
    });
    const { results, end } = await ask(model, ASK_QUESTIONS);

    // The last call has the result of the tool that the last question asked for.
    expect(sent.slice(0, -1).map(({ messages }) => messages.at(-1)?.content)).toEqual(
      ASK_QUESTIONS.map(({ text }) => text),
    );
    expect(sent).toHaveLength(24);
    expect(urls).toEqual(new Set([row.asked]));
    expect(keys).toEqual(Array(24).fill(`Bearer ${row.key}`));
    expect(new Set(sent.map(({ model }) => model))).toEqual(new Set(["made-up/id"]));
    expect(results.at(-1)).toMatchObject({ question: { number: 23 }, passed: true });
    expect(end && endLines(end).at(-1)).toMatch(/ with Local \(made-up\/id\)\.$/);
  });
});

describe("the printed lines", () => {
  it("say pass or fail, the answer, and what was wrong with it", async () => {
    const model = createScriptedModel([
      { text: ["Yes.\n\nAll of it."] },
      { text: ["No."] },
      { error: "bad_key" },
    ]);
    const { results } = await ask(model, [question(3), question(12), question(13)]);

    expect(results.map(resultLines)).toEqual([
      ["PASS  3. Question 3?", "    Yes.", "", "    All of it."],
      ["FAIL 12. Question 12?", "    No.", "    Missing: yes", "    Must not say: no"],
      ["FAIL 13. Question 13?", `    ${messageOf("bad_key")}`],
    ]);
  });

  it("end with how many passed and the tokens used", () => {
    const end: AskEnd = {
      type: "end",
      passed: 18,
      total: 20,
      tokensIn: 12345,
      tokensOut: 678,
      modelName: "Claude (made-up-model)",
    };

    expect(endLines(end)).toEqual([
      "18 of 20 passed.",
      "Tokens: 12345 in, 678 out, with Claude (made-up-model).",
    ]);
  });
});
