import type { Queryable } from "../../db/open.ts";
import type { ChatModel } from "../model/model.ts";
import { getDayTool } from "./getDay.ts";
import { getGoalTool } from "./getGoal.ts";
import { listGoalsTool } from "./listGoals.ts";
import type { ChatTool } from "./tool.ts";

/** Every tool the chat has. Add each new one to this list. */
export function createTools(db: Queryable): readonly ChatTool[] {
  return [listGoalsTool(db), getGoalTool(db), getDayTool(db)];
}

/**
 * The tools that a model may have. It throws for one that writes, since the chat
 * is read-only, and leaves out those that read work or Mentals when the model sends
 * data off the Mac Studio.
 */
export function toolsFor(model: ChatModel, tools: readonly ChatTool[]): readonly ChatTool[] {
  const writer = tools.find(({ access }) => access !== "read");
  if (writer) {
    throw new Error(`The chat is read-only, so it can't have the tool ${writer.name}.`);
  }
  return model.sendsDataOut ? tools.filter(({ data }) => data === "plans") : tools;
}
