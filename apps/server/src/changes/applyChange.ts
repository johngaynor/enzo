import {
  DaySchema,
  EditTaskSchema,
  IdSchema,
  NewTaskSchema,
  type SavedChatChange,
} from "@enzo/shared";
import { z } from "zod";
import type { Queryable } from "../db/open.ts";
import { completeTask, reopenTask } from "./checkOffTask.ts";
import { createTask } from "./createTask.ts";
import { editTask } from "./editTask.ts";

const SavedEditSchema = EditTaskSchema.extend({ id: IdSchema });
const SavedCheckOffSchema = z.object({ id: IdSchema, day: DaySchema.optional() });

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
    case "edit_task": {
      const { id, ...edit } = SavedEditSchema.parse(input);
      editTask(tx, id, edit, now);
      return;
    }
    case "complete_task": {
      const { id, day = null } = SavedCheckOffSchema.parse(input);
      completeTask(tx, id, day, now);
      return;
    }
    case "reopen_task": {
      const { id, day = null } = SavedCheckOffSchema.parse(input);
      reopenTask(tx, id, day, now);
      return;
    }
    default:
      throw new Error(`No change is made for the tool ${tool}.`);
  }
}
