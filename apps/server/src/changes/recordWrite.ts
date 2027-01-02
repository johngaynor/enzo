import type { RecordedRow } from "@enzo/shared";
import { listDeliverables } from "../db/deliverables.ts";
import { readPlanTables } from "../db/export.ts";
import { findGoal, saveGoalAchievedOn } from "../db/goals.ts";
import type { Queryable } from "../db/open.ts";
import { deletePlanRow, insertPlanRow, setPlanRow } from "../db/planRows.ts";
import { keepsAchievedDay, refuseUndo, touchedRows } from "../domain/undo.ts";
import { updateGoalAchieved } from "./deliverables.ts";

/**
 * Runs a write, and gives every goal, deliverable, task and piece of their history that it
 * added, changed or removed, also by a foreign key or a carry-over. `undoWrite` takes it back.
 * Call both in a transaction.
 */
export function recordWrite(tx: Queryable, write: () => unknown): RecordedRow[] {
  const before = readPlanTables(tx);
  write();
  return touchedRows(before, readPlanTables(tx));
}

/**
 * Puts back every row that a recorded write touched, as it was and with the id it had, or
 * refuses to when that would lose something done since. It doesn't ask whether a day is frozen,
 * since it puts back only what was there. A goal's achieved day also depends on what was done
 * to its other deliverables since the write, at `writtenAt`, so it is worked out again at `now`.
 */
export function undoWrite(
  tx: Queryable,
  rows: readonly RecordedRow[],
  { writtenAt, now }: { writtenAt: Date; now: Date },
): void {
  refuseUndo(rows, readPlanTables(tx));
  // The record has each row after the one it points at. The added rows go last, and the other
  // way round, since deleting one would take along any row that still points at it.
  for (const { table, before, after } of rows) {
    if (before && !after) {
      insertPlanRow(tx, table, before);
    }
  }
  for (const { table, id, before, after } of rows) {
    if (before && after) {
      setPlanRow(tx, table, id, before);
    }
  }
  for (const { table, id, before } of rows.toReversed()) {
    if (!before) {
      deletePlanRow(tx, table, id);
    }
  }
  const goalIds = rows
    .filter(({ table }) => table === "deliverables")
    .flatMap(({ before, after }) => [before, after])
    .flatMap((deliverable) => (deliverable ? [Number(deliverable.goalId)] : []));
  for (const goalId of new Set(goalIds)) {
    // A goal that the write added is gone again.
    if (!findGoal(tx, goalId)) {
      continue;
    }
    const goal = rows.find(({ table, id }) => table === "goals" && id === goalId);
    const deliverables = listDeliverables(tx, goalId).map(({ deliverable }) => deliverable);
    if (goal && !keepsAchievedDay(goal, deliverables, writtenAt)) {
      saveGoalAchievedOn(tx, goalId, null);
    }
    updateGoalAchieved(tx, goalId, now);
  }
}
