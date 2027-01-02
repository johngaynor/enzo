import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeyState } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { chooseModel, createStandIn } from "./choose.ts";

const CLAUDE = "Claude (made-up-model)";
const LOCAL = "Local (made-up/id)";
const STAND_IN = "Scripted stand-in";

describe("chooseModel", () => {
  it.each<[what: string, put: (path: string) => void, name: string, keyState: KeyState]>([
    [
      "a key with a line break after it",
      (path) => writeFileSync(path, "sk-ant-made-up-key\n"),
      CLAUDE,
      "present",
    ],
    ["no file", () => {}, STAND_IN, "missing"],
    ["an empty file", (path) => writeFileSync(path, " \n"), STAND_IN, "unusable"],
    ["a folder in the file's place", (path) => mkdirSync(path), STAND_IN, "unusable"],
    [
      "a file with two lines",
      (path) => writeFileSync(path, "sk-ant-made-up-key\nmade-up-note\n"),
      STAND_IN,
      "unusable",
    ],
  ])("with %s, picks the right model", (_what, put, name, keyState) => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
    put(keyFile);

    const choice = chooseModel({ keyFile, model: "made-up-model" });
    const { model, isStandIn, warning } = choice;

    expect(choice.keyState).toBe(keyState);
    expect(model.name).toBe(name);
    expect(isStandIn).toBe(name === STAND_IN);
    expect(model.sendsDataOut).toBe(name === CLAUDE);
    expect(model.runsOnThisMac).toBe(false);
    // The whole warning, so it holds nothing of what is in the file.
    expect(warning).toBe(
      keyState === "unusable"
        ? `The chat uses the stand-in, because the Anthropic key file can't be used: ${keyFile}`
        : undefined,
    );
  });

  it.each<{ inFile: string | undefined; pick: string; name: string; keyState: KeyState }>([
    { inFile: "sk-ant-made-up-key", pick: "local:made-up/id", name: LOCAL, keyState: "present" },
    { inFile: undefined, pick: "local:made-up/id", name: LOCAL, keyState: "missing" },
    { inFile: "", pick: "local:made-up/id", name: LOCAL, keyState: "unusable" },
    { inFile: "sk-ant-made-up-key", pick: "made-up-model", name: CLAUDE, keyState: "present" },
  ])("gives $name for the pick $pick when the key is $keyState", (row) => {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
    if (row.inFile !== undefined) {
      writeFileSync(keyFile, row.inFile);
    }

    const localModel = { id: "made-up/id", name: "Gemma", address: "http://127.0.0.1:8000" };
    const choice = chooseModel({ keyFile, model: row.pick, localModel });

    expect(choice).toEqual({
      model: expect.objectContaining({ name: row.name, runsOnThisMac: row.name === LOCAL }),
      isStandIn: false,
      keyState: row.keyState,
    });
  });
});

describe("createStandIn", () => {
  it("says that no model is set up, and sends nothing off the Mac Studio", async () => {
    const model = createStandIn({ pauseMs: 0 });
    let text = "";
    const request = { instructions: "", conversation: [], tools: [] };
    for await (const part of model.answer(request, new AbortController().signal)) {
      text += part.type === "text" ? part.text : "";
    }

    expect(model.sendsDataOut).toBe(false);
    expect(text).toMatch(
      /^This is a scripted answer\. No model is set up yet, so Enzo can't answer questions\.\n\n/,
    );
  });
});
