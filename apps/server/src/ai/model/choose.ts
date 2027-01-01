import type { ChatModel } from "./model.ts";
import { createScriptedModel } from "./scripted.ts";

/** The one place that picks the model. With no provider set up, it is the stand-in. */
export function chooseModel(): ChatModel {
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
