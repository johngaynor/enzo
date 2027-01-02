import { readFileSync } from "node:fs";
import type { KeyState } from "@enzo/shared";
import { createAnthropicModel } from "./anthropic.ts";
import type { ChatModel } from "./model.ts";
import { createScriptedModel } from "./scripted.ts";

/** Long enough to read along with, to scroll in and to stop. */
const LONG_PART = [
  "\n\nIt goes on for a while, a few words at a time, so that you can see how the Chat screen",
  "works with no key. You can scroll up to read while it is being written, and it then stays",
  "where you are. You can type your next question already, and send it once this answer has",
  "ended. Press Stop to end the answer here, and what was written so far stays on the screen.",
].join(" ");

export type ModelSettings = {
  /** The file that holds Anthropic's key and nothing else. It need not exist. */
  keyFile: string;
  /** Which of Anthropic's models answers when there is a key. */
  model: string;
};

/**
 * The model, whether it is only the stand-in, how the key is, and what to log
 * when there is a key file that is no use.
 */
export type ModelChoice = {
  model: ChatModel;
  isStandIn: boolean;
  keyState: KeyState;
  warning?: string;
};

/**
 * The one place that picks the model. With a key it is Claude, and with none it
 * is the stand-in. It reads the file once, so a new key needs a restart.
 */
export function chooseModel({ keyFile, model }: ModelSettings): ModelChoice {
  const key = readKey(keyFile);
  if (key === "none") {
    return { model: createStandIn(), isStandIn: true, keyState: "missing" };
  }
  if (key === "unusable") {
    return {
      model: createStandIn(),
      isStandIn: true,
      keyState: "unusable",
      warning: `The chat uses the stand-in, because the Anthropic key file can't be used: ${keyFile}`,
    };
  }
  return {
    model: createAnthropicModel({ apiKey: key.text, model }),
    isStandIn: false,
    keyState: "present",
  };
}

export type StandInOptions = {
  /** How long it waits before each piece of its answer. Tests pass 0. */
  pauseMs?: number;
};

/** The stand-in that answers when there is no key, and in every test that passes no model. */
export function createStandIn({ pauseMs = 300 }: StandInOptions = {}): ChatModel {
  return createScriptedModel(
    [
      {
        text: [
          "This is a scripted answer. ",
          "No model is set up yet, ",
          "so Enzo can't answer questions.",
          // Three words at a time, each with the space around it.
          ...(LONG_PART.match(/\s*(?:\S+\s*){1,3}/g) ?? []),
        ],
        pauseMs,
      },
    ],
    { keepsRequests: false },
  );
}

function readKey(keyFile: string): { text: string } | "none" | "unusable" {
  let text: string;
  try {
    text = readFileSync(keyFile, "utf8").trim();
  } catch (error) {
    const isMissing = error instanceof Error && "code" in error && error.code === "ENOENT";
    return isMissing ? "none" : "unusable";
  }
  // One run of visible ASCII. A key that no header can hold would be quoted in
  // the error that fetch throws.
  return /^[\x21-\x7e]+$/.test(text) ? { text } : "unusable";
}
