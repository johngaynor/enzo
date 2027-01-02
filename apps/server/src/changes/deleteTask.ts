import type { Queryable } from "../db/open.ts";
import { deleteTask as deleteTaskRow } from "../db/tasks.ts";
import { taskOrRefuse } from "./findTask.ts";

/**
 * Deletes a task and its moves, or refuses one that isn't there. Call it in a
 * transaction, and catch up on what is due before that.
 */
export function deleteTask(tx: Queryable, id: number): void {
  deleteTaskRow(tx, taskOrRefuse(tx, id).task.id);
}
