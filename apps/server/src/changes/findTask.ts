import type { Queryable } from "../db/open.ts";
import { findTask, type TaskAndMoves } from "../db/tasks.ts";
import { NotFoundError } from "../domain/errors.ts";

export function noSuchTask(): NotFoundError {
  return new NotFoundError("There is no task with that number.");
}

export function taskOrRefuse(db: Queryable, id: number): TaskAndMoves {
  const found = findTask(db, id);
  if (!found) {
    throw noSuchTask();
  }
  return found;
}
