import type { z } from "zod";

/** What a tool found. */
export type ToolAnswer = {
  /** What the model reads. */
  readonly text: string;
  /** What was read, as its part of the answer's source line, such as "your goals". */
  readonly source: string;
};

/**
 * Something the model may call. The chat is read-only, so no tool changes data.
 * The loop checks the input before `status` or `run` gets it. Make one with
 * `defineChatTool`, which types both from `input`.
 */
export type ChatTool<Input extends z.ZodType = z.ZodType> = {
  readonly name: string;
  /** Tells the model what the tool is for. */
  readonly description: string;
  /** Whether it changes data. `toolsFor` refuses one that does. */
  readonly access: "read" | "write";
  /**
   * What it reads: goals, deliverables and tasks, the Work area, or Mentals, such
   * as stress. `toolsFor` keeps all but plans from a model that sends data off the
   * Mac Studio.
   */
  readonly data: "plans" | "work" | "mentals";
  readonly input: Input;
  /** What John sees while it runs, such as "Reading Run a half marathon". It may throw as `run` does. */
  status(input: z.output<Input>, now: Date): string;
  /**
   * Finds the answer. Throw an AppError to tell the model why not, in words it
   * may read. It never sees what any other error says.
   */
  run(input: z.output<Input>, now: Date): ToolAnswer | Promise<ToolAnswer>;
};

export function defineChatTool<Input extends z.ZodType>(tool: ChatTool<Input>): ChatTool {
  return tool;
}
