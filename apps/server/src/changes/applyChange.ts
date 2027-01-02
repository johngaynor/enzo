import { NewTaskSchema, type SavedChatChange } from "@enzo/shared";
import type { Queryable } from "../db/open.ts";
import { createTask } from "./createTask.ts";

/**
 * Makes a change that John confirmed, through the same function as the API route for
 * it, or refuses it as that route does. Every chat tool that writes has its case here.
 */
export function applyChange(
  tx: Queryable,
  { tool, input }: Pick<SavedChatChange, "tool" | "input">,
  now: Date,
): void {
  switch (tool) {
    case "create_task":
      createTask(tx, NewTaskSchema.parse(input), now);
      return;
    default:
      throw new Error(`No change is made for the tool ${tool}.`);
  }
}
