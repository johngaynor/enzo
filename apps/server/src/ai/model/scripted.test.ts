import { describe, expect, it } from "vitest";
import { chooseModel } from "./choose.ts";
import { type ChatModel, ModelError, type ModelPart, type ModelRequest } from "./model.ts";
import { createScriptedModel } from "./scripted.ts";

const REQUEST: ModelRequest = {
  instructions: "",
  conversation: [{ from: "john", text: "hello" }],
  tools: [],
};
const STAYS = new AbortController().signal;

/** Every part of one answer, and the error that ended it, if one did. */
async function play(model: ChatModel, signal: AbortSignal = STAYS) {
  const parts: ModelPart[] = [];
  try {
    for await (const part of model.answer(REQUEST, signal)) {
      parts.push(part);
    }
  } catch (error) {
    return { parts, error };
  }
  return { parts, error: undefined };
}

describe("createScriptedModel", () => {
  it("streams its text, then ends with the requests, the reason and the tokens", async () => {
    const toolRequests = [{ id: "a", tool: "read_goals", input: { active: true } }];
    const model = createScriptedModel([
      { text: ["Let me ", "look."], toolRequests, tokensIn: 12, tokensOut: 5 },
    ]);

    expect(await play(model)).toEqual({
      parts: [
        { type: "text", text: "Let me " },
        { type: "text", text: "look." },
        { type: "end", toolRequests, stop: "wants_tool", tokensIn: 12, tokensOut: 5 },
      ],
      error: undefined,
    });
  });

  it("plays one step for each call, and begins again after the last", async () => {
    const model = createScriptedModel([{ text: ["One"] }, { stop: "refused" }]);
    const end = { type: "end", toolRequests: [], tokensIn: 0, tokensOut: 0 };

    const first = [
      { type: "text", text: "One" },
      { ...end, stop: "finished" },
    ];
    expect((await play(model)).parts).toEqual(first);
    expect((await play(model)).parts).toEqual([{ ...end, stop: "refused" }]);
    expect((await play(model)).parts).toEqual(first);
    expect(model.requests).toEqual([REQUEST, REQUEST, REQUEST]);
  });

  it.each(["unreachable", "bad_key", "over_limit"] as const)(
    "fails as %s after its text",
    async (kind) => {
      const { parts, error } = await play(createScriptedModel([{ text: ["So"], error: kind }]));

      expect(parts).toEqual([{ type: "text", text: "So" }]);
      expect(error).toBeInstanceOf(ModelError);
      expect(error).toMatchObject({ kind });
    },
  );

  it("can break off with no end", async () => {
    const model = createScriptedModel([{ text: ["So"], breaksOff: true }]);
    expect(await play(model)).toEqual({
      parts: [{ type: "text", text: "So" }],
      error: undefined,
    });
  });

  it("can wait until the caller leaves", async () => {
    const caller = new AbortController();
    const played = play(createScriptedModel([{ text: ["So"], waits: true }]), caller.signal);
    const reason = new Error("The caller left");
    caller.abort(reason);

    expect(await played).toEqual({ parts: [{ type: "text", text: "So" }], error: reason });
  });

  it("can pause before each piece, until the caller leaves", async () => {
    const caller = new AbortController();
    // Longer than the test may take, so that only leaving ends it.
    const step = { text: ["So", " far"], pauseMs: 60_000 };
    const played = play(createScriptedModel([step]), caller.signal);
    const reason = new Error("The caller left");
    caller.abort(reason);

    expect(await played).toEqual({ parts: [], error: reason });
  });
});

describe("chooseModel", () => {
  it("gives the stand-in, which sends nothing off the Mac Studio", async () => {
    const model = chooseModel({ pauseMs: 0 });
    const { parts } = await play(model);

    expect(model.sendsDataOut).toBe(false);
    expect(parts.map((part) => (part.type === "text" ? part.text : "")).join("")).toMatch(
      /^This is a scripted answer\. No model is set up yet, so Enzo can't answer questions\.\n\n/,
    );
  });
});
