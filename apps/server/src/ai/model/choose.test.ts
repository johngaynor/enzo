import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { KeyState } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { chooseModel, createStandIn } from "./choose.ts";

const CLAUDE = "Claude (made-up-model)";
const LOCAL = "Local (made-up/id)";
const STAND_IN = "Scripted stand-in";
const LOCAL_MODEL = {
  id: "made-up/id",
  name: "Gemma",
  address: "http://127.0.0.1:8000",
  keyFile: "/made-up/local-model-key",
};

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

    const choice = chooseModel({ keyFile, model: row.pick, localModel: LOCAL_MODEL });

    expect(choice).toEqual({
      model: expect.objectContaining({ name: row.name, runsOnThisMac: row.name === LOCAL }),
      isStandIn: false,
      keyState: row.keyState,
    });
  });

  it.each<{
    what: string;
    put: (path: string) => void;
    pick: string;
    key: string;
    warns: boolean;
  }>([
    {
      what: "a key with a line break after it",
      put: (path) => writeFileSync(path, "made-up-local-key\n"),
      pick: "local:made-up/id",
      key: "made-up-local-key",
      warns: false,
    },
    {
      what: "no file",
      put: () => {},
      pick: "local:made-up/id",
      key: "not-needed",
      warns: false,
    },
    {
      what: "an empty file",
      put: (path) => writeFileSync(path, " \n"),
      pick: "local:made-up/id",
      key: "not-needed",
      warns: true,
    },
    {
      what: "a file with two lines",
      put: (path) => writeFileSync(path, "made-up-local-key\nmade-up-note\n"),
      pick: "local:made-up/id",
      key: "not-needed",
      warns: true,
    },
    {
      what: "a folder in the file's place",
      put: (path) => mkdirSync(path),
      pick: "local:made-up/id",
      key: "not-needed",
      warns: true,
    },
    {
      what: "an empty file, and Claude picked",
      put: (path) => writeFileSync(path, ""),
      pick: "made-up-model",
      key: "sk-ant-made-up-key",
      warns: false,
    },
  ])("with $what for the local model, asks with the key $key", async (row) => {
    const folder = mkdtempSync(join(tmpdir(), "enzo-key-"));
    const keyFile = join(folder, "anthropic-key");
    writeFileSync(keyFile, "sk-ant-made-up-key");
    const localModel = { ...LOCAL_MODEL, keyFile: join(folder, "local-model-key") };
    row.put(localModel.keyFile);
    const sent: (string | null)[] = [];

    const { model, isStandIn, warning } = chooseModel({
      keyFile,
      model: row.pick,
      localModel,
      fetch: async (_url, init) => {
        sent.push(new Headers(init?.headers as Record<string, string>).get("authorization"));
        return Response.json({}, { status: 401 });
      },
    });
    const ask = async () => {
      const request = { instructions: "", conversation: [], tools: [] };
      for await (const _part of model.answer(request, new AbortController().signal)) {
        // Only what was sent counts.
      }
    };
    await expect(ask()).rejects.toThrow();

    expect(sent).toEqual([`Bearer ${row.key}`]);
    expect(isStandIn).toBe(false);
    // The whole warning, so it holds nothing of what is in the file.
    expect(warning).toBe(
      row.warns
        ? `The model on this Mac is asked with no key, because its key file can't be used: ${localModel.keyFile}`
        : undefined,
    );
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
