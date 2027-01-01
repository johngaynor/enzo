import type { z } from "zod";

/**
 * Something the model may call. The chat is read-only, so no tool changes data.
 * The loop checks the input before `status` or `run` gets it. Make one with
 * `defineChatTool`, which types both from `input`.
 */
export type ChatTool<Input extends z.ZodType = z.ZodType> = {
  readonly name: string;
  /** Tells the model what the tool is for. */
  readonly description: string;
  readonly input: Input;
  /** What John sees while it runs, such as "Reading Run a half marathon". */
  status(input: z.output<Input>): string;
  /**
   * What the model reads. Throw an AppError to tell the model why not, in words
   * it may read. It never sees what any other error says.
   */
  run(input: z.output<Input>, now: Date): string | Promise<string>;
};

export function defineChatTool<Input extends z.ZodType>(tool: ChatTool<Input>): ChatTool {
  return tool;
}
