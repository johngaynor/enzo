import type { ChatModel } from "./model.ts";
import { createScriptedModel } from "./scripted.ts";

/** Long enough to read along with, to scroll in and to stop. */
const LONG_PART = [
  "\n\nIt goes on for a while, a few words at a time, so that you can see how the Chat screen",
  "works with no key. You can scroll up to read while it is being written, and it then stays",
  "where you are. You can type your next question already, and send it once this answer has",
  "ended. Press Stop to end the answer here, and what was written so far stays on the screen.",
].join(" ");

export type ChooseModelOptions = {
  /** How long the stand-in waits before each piece of its answer. Tests pass 0. */
  pauseMs?: number;
};

/** The one place that picks the model. With no provider set up, it is the stand-in. */
export function chooseModel({ pauseMs = 300 }: ChooseModelOptions = {}): ChatModel {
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
