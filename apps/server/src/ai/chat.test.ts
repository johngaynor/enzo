import type { ChatEvent } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { NotFoundError } from "../domain/errors.ts";
import { TEST_NOW } from "../testApp.ts";
import { type AnswerOptions, answerQuestion, type EndedAnswer, type ModelCall } from "./chat.ts";
import { createScriptedModel, type ScriptedStep } from "./model/scripted.ts";
import { defineChatTool } from "./tools/tool.ts";

/** A made-up tool that reads one goal. */
const readGoal = defineChatTool({
  name: "read_goal",
  description: "Reads one goal.",
  access: "read",
  data: "plans",
  input: z.object({ title: z.string() }),
  status: ({ title }) => `Reading ${title}`,
  run: ({ title }, now) => ({ text: `${title}, as of ${now.toISOString()}`, source: title }),
});

/** Begins one question, and collects what the model got, what was recorded and what was logged. */
function begin(steps: ScriptedStep[], options: Partial<AnswerOptions> = {}) {
  const model = createScriptedModel(steps);
  const logged: unknown[] = [];
  const calls: ModelCall[] = [];
  const answers: EndedAnswer[] = [];
  const stream = answerQuestion({
    model,
    tools: [readGoal],
    instructions: "Be brief.",
    conversation: [],
    question: "How is it going?",
    now: TEST_NOW,
    isAiOn: () => true,
    signal: new AbortController().signal,
    log: { error: (details, message) => logged.push({ details, message }) },
    recorder: {
      called: (call) => calls.push(call),
      answered: (answer) => {
        answers.push(answer);
        return (answer.proposals ?? []).map(({ summary }, index) => ({
          id: index + 1,
          summary,
          state: "waiting",
        }));
      },
    },
    ...options,
  });
  return { stream, requests: model.requests, logged, calls, answers };
}

/** Asks one question and collects what came back too. */
async function ask(steps: ScriptedStep[], options: Partial<AnswerOptions> = {}) {
  const { stream, ...rest } = begin(steps, options);
  const events: ChatEvent[] = [];
  for await (const event of stream) {
    events.push(event);
  }
  return { events, ...rest };
}

/** What is recorded of one call to the stand-in. */
const call = (tokensIn: number | null, tokensOut: number | null): ModelCall => ({
  calledAt: TEST_NOW.toISOString(),
  model: "Scripted stand-in",
  tokensIn,
  tokensOut,
});

const asksFor = (tool: string, input: unknown) => ({ toolRequests: [{ id: "a", tool, input }] });
const answered = (text: string, source?: string) => ({
  type: "done",
  message: { from: "enzo", text, source },
});

describe("answerQuestion", () => {
  it("streams a plain answer and stops", async () => {
    const { events, requests, logged } = await ask([{ text: ["On ", "pace."] }], {
      conversation: [
        { from: "john", text: "Hi" },
        { from: "enzo", text: "Hello", source: "From: your goals" },
      ],
    });

    expect(events).toEqual([
      { type: "text", text: "On " },
      { type: "text", text: "pace." },
      answered("On pace."),
    ]);
    expect(requests).toHaveLength(1);
    expect(requests[0]).toMatchObject({
      instructions: "Be brief.",
      tools: [
        {
          name: "read_goal",
          description: "Reads one goal.",
          inputSchema: { type: "object", properties: { title: { type: "string" } } },
        },
      ],
    });
    // The source line is for John, so the model doesn't get it.
    expect(requests[0]?.conversation).toEqual([
      { from: "john", text: "Hi" },
      { from: "enzo", text: "Hello", toolRequests: [] },
      { from: "john", text: "How is it going?" },
    ]);
    expect(logged).toEqual([]);
  });

  it("runs every tool asked for, sends the results in one message, then answers", async () => {
    const toolRequests = [
      { id: "a", tool: "read_goal", input: { title: "Run a marathon" } },
      { id: "b", tool: "read_goal", input: { title: "Learn to sail" } },
    ];
    // The first tool ends last, so the order of the results isn't the order of ending.
    const slowFirst = defineChatTool({
      name: "read_goal",
      description: "Reads one goal.",
      access: "read",
      data: "plans",
      input: z.object({ title: z.string() }),
      status: ({ title }) => `Reading ${title}`,
      run: async ({ title }, now) => {
        await new Promise((resolve) => setTimeout(resolve, title === "Run a marathon" ? 20 : 0));
        return { text: `${title}, as of ${now.toISOString()}`, source: title };
      },
    });
    const { events, requests, calls, answers } = await ask(
      [
        { text: ["Let me look."], toolRequests, tokensIn: 900, tokensOut: 20 },
        { text: ["Both are on pace."], tokensIn: 1200, tokensOut: 34 },
      ],
      { tools: [slowFirst] },
    );

    expect(calls).toEqual([call(900, 20), call(1200, 34)]);
    expect(answers).toEqual([
      {
        text: "Let me look.\n\nBoth are on pace.",
        source: "From: Run a marathon, and Learn to sail",
        state: "finished",
      },
    ]);

    expect(events).toEqual([
      { type: "text", text: "Let me look." },
      { type: "status", text: "Reading Run a marathon" },
      { type: "status", text: "Reading Learn to sail" },
      { type: "text", text: "\n\n" },
      { type: "text", text: "Both are on pace." },
      answered("Let me look.\n\nBoth are on pace.", "From: Run a marathon, and Learn to sail"),
    ]);
    expect(requests).toHaveLength(2);
    const at = TEST_NOW.toISOString();
    expect(requests[1]?.conversation).toEqual([
      { from: "john", text: "How is it going?" },
      { from: "enzo", text: "Let me look.", toolRequests },
      {
        from: "tools",
        results: [
          { requestId: "a", text: `Run a marathon, as of ${at}`, failed: false },
          { requestId: "b", text: `Learn to sail, as of ${at}`, failed: false },
        ],
      },
    ]);
  });

  it("runs the tools that write one after another, and gives what they proposed in order", async () => {
    const order: string[] = [];
    const slow = (name: string, access: "read" | "write") =>
      defineChatTool({
        name,
        description: "Takes a while.",
        access,
        data: "plans",
        input: z.object({ title: z.string() }),
        status: ({ title }) => title,
        run: async ({ title }) => {
          order.push(`begin ${title}`);
          // The first of each kind takes longest.
          await new Promise((resolve) => setTimeout(resolve, title.endsWith("1") ? 20 : 0));
          order.push(`end ${title}`);
          return access === "write"
            ? { text: "Proposed.", proposal: { tool: name, input: { title }, summary: title } }
            : { text: "Read.", source: title };
        },
      });
    const asks = (...titles: string[]): ScriptedStep => ({
      toolRequests: titles.map((title) => ({
        id: title,
        tool: title.startsWith("write") ? "add" : "look",
        input: { title },
      })),
    });
    const { events, answers } = await ask(
      [asks("write 1", "read 1", "write 2", "read 2"), asks("write 3"), { text: ["Proposed."] }],
      { tools: [slow("add", "write"), slow("look", "read")] },
    );

    const writes = ["write 1", "write 2", "write 3"];
    expect(order.filter((each) => each.includes("write"))).toEqual(
      writes.flatMap((title) => [`begin ${title}`, `end ${title}`]),
    );
    expect(order.indexOf("begin read 2")).toBeLessThan(order.indexOf("end read 1"));
    expect(answers).toEqual([
      {
        text: "Proposed.",
        source: "From: read 1, and read 2",
        state: "finished",
        proposals: writes.map((title) => ({ tool: "add", input: { title }, summary: title })),
      },
    ]);
    expect(events.at(-1)).toMatchObject({
      type: "done",
      message: {
        changes: writes.map((summary, index) => ({ id: index + 1, summary, state: "waiting" })),
      },
    });
  });

  // Each list is one round, and a title that isn't text makes the tool fail.
  it.each([
    ["one source", [["Sail"]], "From: Sail"],
    ["two sources, from two rounds", [["Sail"], ["Run"]], "From: Sail, and Run"],
    ["three sources", [["Sail", "Run"], ["Read"]], "From: Sail, Run, and Read"],
    ["a source that was read twice", [["Sail", "Run"], ["Sail"]], "From: Sail, and Run"],
    ["a tool that failed beside one that ran", [[3, "Run"]], "From: Run"],
    ["only a tool that failed", [[3]], undefined],
  ])("says where the answer came from: %s", async (_what, rounds, source) => {
    const { events } = await ask([
      ...rounds.map((titles) => ({
        toolRequests: titles.map((title, index) => ({
          id: String(index),
          tool: "read_goal",
          input: { title },
        })),
      })),
      { text: ["On pace."] },
    ]);

    expect(events.at(-1)).toEqual(answered("On pace.", source));
  });

  const SECRET = "made-up private title";
  const failing = (error: unknown, where: "run" | "status" = "run") =>
    defineChatTool({
      name: "read_goal",
      description: "Fails.",
      access: "read",
      data: "plans",
      input: z.object({ title: z.string() }),
      status: () => {
        if (where === "status") {
          throw error;
        }
        return "Reading";
      },
      run: () => {
        throw error;
      },
    });
  const surprise = Object.assign(new Error(`SQLITE_ERROR near ${SECRET}`), {
    code: "SQLITE_ERROR",
  });
  const unknownText = "The tool read_goal failed, so what it would have said isn't known.";

  it.each([
    ["throws an error of its own", failing(surprise), "read_goal", { title: SECRET }, unknownText],
    [
      "can't give its status line",
      failing(surprise, "status"),
      "read_goal",
      { title: SECRET },
      unknownText,
    ],
    [
      "refuses on purpose",
      failing(new NotFoundError("There is no such goal.")),
      "read_goal",
      { title: SECRET },
      "There is no such goal.",
    ],
    ["doesn't exist", readGoal, "read_mind", {}, "There is no tool called read_mind."],
    [
      "gets bad input",
      readGoal,
      "read_goal",
      { title: 3 },
      expect.stringMatching(/^The input isn't valid: title: ./),
    ],
  ])("tells the model when a tool %s, and goes on", async (_what, tool, name, input, text) => {
    const { events, requests, logged } = await ask(
      [asksFor(name, input), { text: ["I can't tell."] }],
      { tools: [tool] },
    );

    expect(requests[1]?.conversation.at(-1)).toEqual({
      from: "tools",
      results: [{ requestId: "a", text, failed: true }],
    });
    expect(events.at(-1)).toEqual(answered("I can't tell."));
    // Only a surprise is logged, and never what it or the input said.
    expect(logged).toEqual(
      text === unknownText
        ? [
            {
              details: { tool: "read_goal", errorName: "Error", errorCode: "SQLITE_ERROR" },
              message: "A chat tool failed",
            },
          ]
        : [],
    );
  });

  it.each([
    ["the model refuses", { text: ["I"], stop: "refused" }, "refused"],
    ["the answer is cut off", { text: ["I"], stop: "cut_off" }, "cut_off"],
    ["the model can't be reached", { error: "unreachable" }, "unreachable"],
    ["the key is bad", { error: "bad_key" }, "bad_key"],
    ["the limit is reached", { error: "over_limit" }, "over_limit"],
    ["the connection is lost", { text: ["I"], breaksOff: true }, "unreachable"],
    ["the model finishes with no text", {}, "failed"],
    ["the model wants a tool and names none", { stop: "wants_tool" }, "failed"],
  ] satisfies [string, ScriptedStep, string][])(
    "ends in one error and never asks twice when %s",
    async (_what, step, kind) => {
      const { events, requests, calls, answers } = await ask([
        { ...step, tokensIn: 900, tokensOut: 20 },
        { text: ["A second answer"] },
      ]);

      expect(events).toEqual([
        ...("text" in step ? [{ type: "text", text: "I" }] : []),
        { type: "error", kind, message: expect.any(String) },
      ]);
      expect(requests).toHaveLength(1);
      // A call that fails or breaks off never gives its counts.
      const gaveCounts = !("error" in step || "breaksOff" in step);
      expect(calls).toEqual([gaveCounts ? call(900, 20) : call(null, null)]);
      expect(answers).toEqual([{ text: "text" in step ? "I" : "", source: null, state: "failed" }]);
    },
  );

  it("doesn't pass what it said before a tool off as the answer", async () => {
    const { events } = await ask([
      { text: ["Let me look."], ...asksFor("read_goal", { title: "Learn to sail" }) },
      {},
    ]);

    expect(events.at(-1)).toMatchObject({ type: "error", kind: "failed" });
    expect(events.map((event) => event.type)).not.toContain("done");
  });

  it("stops after 6 rounds with a plain message", async () => {
    const { events, requests } = await ask([asksFor("read_goal", { title: "Learn to sail" })]);

    expect(requests).toHaveLength(6);
    // The tools asked for in the last round aren't run, since no round would read them.
    expect(events.filter((event) => event.type === "status")).toHaveLength(5);
    expect(events.at(-1)).toEqual({
      type: "error",
      kind: "too_many_rounds",
      message: "Enzo stopped after 6 rounds without reaching an answer.",
    });
  });

  it("says nothing more and never asks again once the caller leaves", async () => {
    const caller = new AbortController();
    const leavesDuringRun = defineChatTool({
      name: "read_goal",
      description: "The caller leaves while it runs.",
      access: "read",
      data: "plans",
      input: z.object({}),
      status: () => "Reading",
      run: () => {
        caller.abort();
        return { text: "Too late", source: "a goal" };
      },
    });
    const { events, requests, answers } = await ask(
      [asksFor("read_goal", {}), { text: ["A second answer"] }],
      { tools: [leavesDuringRun], signal: caller.signal },
    );

    expect(events).toEqual([{ type: "status", text: "Reading" }]);
    expect(requests).toHaveLength(1);
    expect(answers).toEqual([{ text: "", source: null, state: "stopped" }]);
  });

  it.each<[string, (stream: AsyncGenerator<ChatEvent>, caller: AbortController) => unknown]>([
    [
      "leaves while the model answers",
      (stream, caller) => {
        const next = stream.next();
        caller.abort();
        return next;
      },
    ],
    ["closes the stream between two events", (stream) => stream.return(undefined)],
  ])("records the answer as it stood when the caller %s", async (_what, leave) => {
    const caller = new AbortController();
    const { stream, calls, answers, logged } = begin([{ text: ["3 of"], waits: true }], {
      signal: caller.signal,
    });
    expect(await stream.next()).toEqual({ done: false, value: { type: "text", text: "3 of" } });

    expect(await leave(stream, caller)).toEqual({ done: true, value: undefined });

    expect(calls).toEqual([call(null, null)]);
    expect(answers).toEqual([{ text: "3 of", source: null, state: "stopped" }]);
    expect(logged).toEqual([]);
  });

  describe("when the recorder fails", () => {
    const fail = () => {
      throw surprise;
    };
    const facts = { errorName: "Error", errorCode: "SQLITE_ERROR" };
    const log = { details: facts, message: "What the chat did couldn't be saved" };

    it.each([
      ["a call", { called: fail, answered: () => [] }],
      ["the answer", { called: () => {}, answered: fail }],
    ])("to save %s, ends in an error and logs nothing private", async (_what, recorder) => {
      const { events, logged } = await ask([{ text: ["On pace."] }], { recorder });

      expect(events).toEqual([
        { type: "text", text: "On pace." },
        { type: "error", kind: "failed", message: "Something went wrong on the server." },
      ]);
      expect(logged).toEqual([log]);
    });

    it("asks the model nothing more", async () => {
      const recorder = { called: fail, answered: () => [] };
      const { requests } = await ask([asksFor("read_goal", { title: "Learn to sail" })], {
        recorder,
      });

      expect(requests).toHaveLength(1);
    });

    it("throws nothing at a caller who left", async () => {
      const { stream, logged } = begin([{ text: ["3 of"], waits: true }], {
        recorder: { called: fail, answered: fail },
      });
      await stream.next();

      expect(await stream.return(undefined)).toEqual({ done: true, value: undefined });
      expect(logged).toEqual([log, log]);
    });
  });
});
