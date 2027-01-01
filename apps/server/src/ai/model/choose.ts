import { readFileSync } from "node:fs";
import { createAnthropicModel } from "./anthropic.ts";
import type { ChatModel } from "./model.ts";
import { createScriptedModel } from "./scripted.ts";

export type ModelSettings = {
  /** The file that holds Anthropic's key and nothing else. It need not exist. */
  keyFile: string;
  /** Which of Anthropic's models answers when there is a key. */
  model: string;
};

/**
 * The model, whether it is only the stand-in, and what to log when there is a
 * key file that is no use.
 */
export type ModelChoice = { model: ChatModel; isStandIn: boolean; warning?: string };

/**
 * The one place that picks the model. With a key it is Claude, and with none it
 * is the stand-in. It reads the file once, so a new key needs a restart.
 */
export function chooseModel({ keyFile, model }: ModelSettings): ModelChoice {
  const key = readKey(keyFile);
  if (key === "none") {
    return { model: createStandIn(), isStandIn: true };
  }
  if (key === "unusable") {
    return {
      model: createStandIn(),
      isStandIn: true,
      warning: `The chat uses the stand-in, because the Anthropic key file can't be used: ${keyFile}`,
    };
  }
  return { model: createAnthropicModel({ apiKey: key.text, model }), isStandIn: false };
}

/** The stand-in that answers when there is no key, and in every test that passes no model. */
export function createStandIn(): ChatModel {
  return createScriptedModel(
    [
      {
        text: [
          "This is a scripted answer. ",
          "No model is set up yet, ",
          "so Enzo can't answer questions.",
        ],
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
