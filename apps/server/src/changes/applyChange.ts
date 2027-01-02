import {
  EditDeliverableSchema,
  EditGoalSchema,
  IdSchema,
  NewDeliverableSchema,
  NewGoalSchema,
  NewTaskSchema,
  type SavedChatChange,
} from "@enzo/shared";
import { z } from "zod";
import type { Queryable } from "../db/open.ts";
import { createTask } from "./createTask.ts";
import {
  createDeliverable,
  editDeliverable,
  finishDeliverable,
  reopenDeliverable,
} from "./deliverables.ts";
import { createGoal, dropGoal, editGoal, restoreGoal } from "./goals.ts";

const WithId = z.object({ id: IdSchema });

/**
 * Makes a change that John confirmed, through the same function as the API route for
 * it, or refuses it as that route does. Every chat tool that writes has its case here.
 */
export function applyChange(
  tx: Queryable,
  { tool, input }: Pick<SavedChatChange, "tool" | "input">,
  now: Date,
): void {
  const idOf = () => WithId.parse(input).id;
  switch (tool) {
    case "create_goal":
      createGoal(tx, NewGoalSchema.parse(input));
      return;
    case "edit_goal":
      editGoal(tx, idOf(), EditGoalSchema.parse(input), now);
      return;
    case "drop_goal":
      dropGoal(tx, idOf(), now);
      return;
    case "restore_goal":
      restoreGoal(tx, idOf());
      return;
    case "create_deliverable":
      createDeliverable(tx, NewDeliverableSchema.parse(input), now);
      return;
    case "edit_deliverable":
      editDeliverable(tx, idOf(), EditDeliverableSchema.parse(input), now);
      return;
    case "finish_deliverable":
      finishDeliverable(tx, idOf(), now);
      return;
    case "reopen_deliverable":
      reopenDeliverable(tx, idOf(), now);
      return;
    case "create_task":
      createTask(tx, NewTaskSchema.parse(input), now);
      return;
    default:
      throw new Error(`No change is made for the tool ${tool}.`);
  }
}
