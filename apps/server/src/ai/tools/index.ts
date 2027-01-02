import type { Queryable } from "../../db/open.ts";
import type { ChatModel } from "../model/model.ts";
import { completeTaskTool, reopenTaskTool } from "./checkOffTask.ts";
import { createTaskTool } from "./createTask.ts";
import { deleteDeliverableTool, deleteGoalTool, deleteTaskTool } from "./deletes.ts";
import {
  createDeliverableTool,
  editDeliverableTool,
  finishDeliverableTool,
  reopenDeliverableTool,
} from "./deliverableChanges.ts";
import { editTaskTool } from "./editTask.ts";
import { getDayTool } from "./getDay.ts";
import { getGoalTool } from "./getGoal.ts";
import { createGoalTool, dropGoalTool, editGoalTool, restoreGoalTool } from "./goalChanges.ts";
import { listDeadlinesTool } from "./listDeadlines.ts";
import { listGoalsTool } from "./listGoals.ts";
import type { ChatTool } from "./tool.ts";

/** Every tool the chat has. Add each new one to this list. */
export function createTools(db: Queryable): readonly ChatTool[] {
  return [
    listGoalsTool(db),
    getGoalTool(db),
    listDeadlinesTool(db),
    getDayTool(db),
    createGoalTool(),
    editGoalTool(db),
    dropGoalTool(db),
    restoreGoalTool(db),
    deleteGoalTool(db),
    createDeliverableTool(db),
    editDeliverableTool(db),
    finishDeliverableTool(db),
    reopenDeliverableTool(db),
    deleteDeliverableTool(db),
    createTaskTool(db),
    editTaskTool(db),
    completeTaskTool(db),
    reopenTaskTool(db),
    deleteTaskTool(db),
  ];
}

/**
 * The tools that a model may have. It leaves out those that read work or Mentals when
 * the model sends data off the Mac Studio. One that writes may go to any model, since
 * it only proposes a change, and the chat changes data only after John confirms.
 */
export function toolsFor(model: ChatModel, tools: readonly ChatTool[]): readonly ChatTool[] {
  return model.sendsDataOut ? tools.filter(({ data }) => data === "plans") : tools;
}
