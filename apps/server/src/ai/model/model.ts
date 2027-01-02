/**
 * What every model provider supplies, in Enzo's own shapes. Each provider has
 * one adapter in this folder that turns these into its own and back, so that
 * nothing outside the folder knows a provider's shapes.
 */
export type ChatModel = {
  /** What `token_uses` records, so it stays the same for a model. */
  readonly name: string;
  /** What a person calls it, such as "Claude Sonnet 5.6". */
  readonly displayName: string;
  /** The company that questions are sent to, or `null` when they stay on the Mac Studio. */
  readonly provider: string | null;
  /** Whether a question leaves the Mac Studio when this model answers it. */
  readonly sendsDataOut: boolean;
  /** Whether it is a real model that runs on the Mac Studio. The stand-in is no model, so it isn't. */
  readonly runsOnThisMac: boolean;
  /**
   * Streams one answer: its text in pieces, then one `end`. A failure is a
   * ModelError, or a plain Error when it fits none of the kinds, such as a
   * request that the provider rejects as invalid. It stops when `signal` is
   * aborted.
   *
   * It calls the provider once and never tries again by itself, so turn off the
   * retries of the provider's SDK too. Only John asking again sends a question
   * twice.
   */
  answer(request: ModelRequest, signal: AbortSignal): AsyncIterable<ModelPart>;
};

export type ModelRequest = {
  /** What the model is told before the conversation. Empty for nothing. */
  readonly instructions: string;
  /** Oldest first. */
  readonly conversation: readonly ModelMessage[];
  /** What the model may ask for. */
  readonly tools: readonly ModelTool[];
};

export type ModelMessage =
  | { readonly from: "john"; readonly text: string }
  | {
      readonly from: "enzo";
      /** Empty when Enzo only asked for tools. */
      readonly text: string;
      readonly toolRequests: readonly ToolRequest[];
    }
  /** The results of every tool that the message before asked for, in the same order. */
  | { readonly from: "tools"; readonly results: readonly ToolResult[] };

/** A tool as the model sees it. */
export type ModelTool = {
  readonly name: string;
  readonly description: string;
  /** What the input must look like, as JSON Schema. */
  readonly inputSchema: Readonly<Record<string, unknown>>;
};

/** The model asking for a tool. Nobody has checked `input` yet. */
export type ToolRequest = { readonly id: string; readonly tool: string; readonly input: unknown };

/** What a tool said. When it `failed`, `text` tells the model why. */
export type ToolResult = {
  readonly requestId: string;
  readonly text: string;
  readonly failed: boolean;
};

/** Why the model stopped. `cut_off` means that it hit the length limit. */
export type StopReason = "finished" | "wants_tool" | "cut_off" | "refused";

export type ModelEnd = {
  readonly type: "end";
  readonly toolRequests: readonly ToolRequest[];
  readonly stop: StopReason;
  readonly tokensIn: number;
  readonly tokensOut: number;
};

export type ModelPart = { readonly type: "text"; readonly text: string } | ModelEnd;

export type ModelErrorKind = "unreachable" | "bad_key" | "over_limit";

/**
 * The model gave no answer. An adapter turns each of its provider's errors that
 * fits a kind into one of these. Any other, such as a request that the provider
 * rejects as invalid, becomes a plain Error that quotes nothing of the request.
 */
export class ModelError extends Error {
  readonly kind: ModelErrorKind;

  constructor(kind: ModelErrorKind, options?: ErrorOptions) {
    super(`The model failed: ${kind}`, options);
    this.name = "ModelError";
    this.kind = kind;
  }
}
