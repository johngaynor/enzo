import type { NewTask } from "@enzo/shared";
import { findDeliverable } from "../db/deliverables.ts";
import type { Queryable } from "../db/open.ts";
import { addTask } from "../db/tasks.ts";
import { NotFoundError } from "../domain/errors.ts";
import { refuseFrozenDay } from "../domain/tasks.ts";
import { runCarryOver } from "../jobs/carryOver.ts";

export function refuseMissingDeliverable(db: Queryable, id: number): void {
  if (!findDeliverable(db, id)) {
    throw new NotFoundError("There is no deliverable with that number.");
  }
}

/** Refuses a new task under a deliverable that isn't there, or on a frozen day. It saves nothing. */
export function refuseNewTask(db: Queryable, input: NewTask, now: Date): void {
  const { day = null, deliverableId } = input;
  if (deliverableId != null) {
    refuseMissingDeliverable(db, deliverableId);
  }
  refuseFrozenDay(day, now);
}

/**
 * Creates a task, or refuses it, and gives its id. Call it in a transaction, and
 * catch up on what is due before that. One made on yesterday's list, which is open
 * until noon, is carried over at once.
 */
export function createTask(tx: Queryable, input: NewTask, now: Date): number {
  refuseNewTask(tx, input, now);
  const { id } = addTask(tx, input);
  runCarryOver(tx, now);
  return id;
}
