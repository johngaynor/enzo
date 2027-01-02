import type { SavedChatChange } from "@enzo/shared";
import type { z } from "zod";

/** A change that a tool proposes: the tool's name, its checked input, and what it does, for a person. */
export type Proposal = Pick<SavedChatChange, "tool" | "input" | "summary">;

/** What the model reads when a tool has proposed a change. */
export const PROPOSED = "Proposed. Nothing is changed until John confirms it.";

/** What a tool found, or what it proposes. */
export type ToolAnswer = {
  /** What the model reads. */
  readonly text: string;
} & (
  | {
      /** What was read, as its part of the answer's source line, such as "your goals". */
      readonly source: string;
      readonly proposal?: undefined;
    }
  | {
      /** The change that John may confirm. Only a tool that writes has one. */
      readonly proposal: Proposal;
      readonly source?: undefined;
    }
);

/**
 * Something the model may call. The chat changes data only after John confirms, so a
 * tool that writes hands back a proposed change and never writes. The loop checks the
 * input before `status` or `run` gets it. Make one with `defineChatTool`, which types
 * both from `input`.
 */
export type ChatTool<Input extends z.ZodType = z.ZodType> = {
  readonly name: string;
  /** Tells the model what the tool is for. */
  readonly description: string;
  /**
   * Whether it is about a change. One with "write" only proposes it. The confirm route
   * applies it with `applyChange`, which needs a case for the tool.
   */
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
   * Finds the answer, or checks the change that it proposes. Throw an AppError to tell
   * the model why not, in words it may read. It never sees what any other error says.
   */
  run(input: z.output<Input>, now: Date): ToolAnswer | Promise<ToolAnswer>;
};

export function defineChatTool<Input extends z.ZodType>(tool: ChatTool<Input>): ChatTool {
  return tool;
}
