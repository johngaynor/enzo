import type { KeyState } from "@enzo/shared";
import { type LocalModel, localModelPick } from "../../domain/chatModel.ts";
import { type AnthropicOptions, createAnthropicModel } from "./anthropic.ts";
import { readKey } from "./keyFile.ts";
import { createLocalModel } from "./local.ts";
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
  /** The pick: the id of one of Anthropic's models, or `localModelPick` of the local one. */
  model: string;
  /** The model on this Mac, if the settings name one. */
  localModel?: LocalModel;
  /** Stands in for the network in tests, so that none calls Anthropic. */
  fetch?: AnthropicOptions["fetch"];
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

/** Gives the model that answers and how its key is, as they are when it is called. */
export type ModelInUse = () => Pick<ModelChoice, "model" | "keyState">;

/**
 * The one place that picks the model. A pick of the local model needs no key. For any
 * other it is Claude with a key, and the stand-in with none. It reads the file each
 * time, so the server asks it again for each question, and a new key counts from the
 * next one.
 */
export function chooseModel({ keyFile, model, localModel, fetch }: ModelSettings): ModelChoice {
  const key = readKey(keyFile);
  if (localModel && model === localModelPick(localModel.id)) {
    return {
      model: createLocalModel(localModel, fetch),
      isStandIn: false,
      keyState: key === "none" ? "missing" : key === "unusable" ? "unusable" : "present",
    };
  }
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
    model: createAnthropicModel({ apiKey: key.text, model, fetch }),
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
