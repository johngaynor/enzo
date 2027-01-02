import { setTimeout } from "node:timers/promises";
import {
  type ChatModel,
  ModelError,
  type ModelErrorKind,
  type ModelPart,
  type ModelRequest,
  type StopReason,
  type ToolRequest,
} from "./model.ts";

/** What the stand-in does in one call. */
export type ScriptedStep = {
  /** The pieces of text it streams first. */
  text?: readonly string[];
  /** How long it waits before each piece, unless the caller leaves. No time when left out. */
  pauseMs?: number;
  toolRequests?: readonly ToolRequest[];
  /** `wants_tool` when there are tool requests and `finished` otherwise, when left out. */
  stop?: StopReason;
  tokensIn?: number;
  tokensOut?: number;
  /** Fails in this way after the text. */
  error?: ModelErrorKind;
  /** Stops after the text with no end, as a lost connection does. */
  breaksOff?: boolean;
  /** Waits after the text until the caller leaves. */
  waits?: boolean;
};

export type ScriptedModel = ChatModel & {
  /** A copy of each request it got, oldest first. */
  readonly requests: readonly ModelRequest[];
};

export type ScriptedOptions = {
  /** Whether to keep the requests. Off in the running server, where they would pile up. */
  keepsRequests?: boolean;
};

/**
 * A stand-in for a model, for tests and for running with no key. It plays one
 * step for each call, and begins again after the last. It calls nothing, so
 * nothing leaves the Mac Studio.
 */
export function createScriptedModel(
  steps: readonly ScriptedStep[],
  { keepsRequests = true }: ScriptedOptions = {},
): ScriptedModel {
  const requests: ModelRequest[] = [];
  let next = 0;

  return {
    name: "Scripted stand-in",
    displayName: "Scripted stand-in",
    provider: null,
    sendsDataOut: false,
    runsOnThisMac: false,
    requests,
    answer(request, signal) {
      const step = steps[next];
      if (!step) {
        throw new Error("A scripted model needs at least one step");
      }
      next = (next + 1) % steps.length;
      if (keepsRequests) {
        requests.push(structuredClone(request));
      }
      return play(step, signal);
    },
  };
}

async function* play(step: ScriptedStep, signal: AbortSignal): AsyncGenerator<ModelPart> {
  for (const text of step.text ?? []) {
    if (step.pauseMs) {
      await pause(step.pauseMs, signal);
    }
    yield { type: "text", text };
  }
  if (step.waits) {
    await untilAborted(signal);
  }
  if (step.error) {
    throw new ModelError(step.error);
  }
  if (step.breaksOff) {
    return;
  }
  const toolRequests = step.toolRequests ?? [];
  yield {
    type: "end",
    toolRequests,
    stop: step.stop ?? (toolRequests.length > 0 ? "wants_tool" : "finished"),
    tokensIn: step.tokensIn ?? 0,
    tokensOut: step.tokensOut ?? 0,
  };
}

/** Waits this long, or throws the signal's reason as soon as it is aborted. */
async function pause(ms: number, signal: AbortSignal): Promise<void> {
  try {
    await setTimeout(ms, undefined, { signal });
  } catch {
    throw signal.reason;
  }
}

/** Waits until the signal is aborted, then throws its reason. */
function untilAborted(signal: AbortSignal): Promise<never> {
  return new Promise((_resolve, reject) => {
    const leave = () => reject(signal.reason);
    if (signal.aborted) {
      leave();
    } else {
      signal.addEventListener("abort", leave, { once: true });
    }
  });
}
