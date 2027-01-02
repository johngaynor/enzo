import type { PlanRow, RecordedRow } from "@enzo/shared";
import { eq } from "drizzle-orm";
import type { SQLiteColumn, SQLiteTable } from "drizzle-orm/sqlite-core";
import type { Queryable } from "./open.ts";
import {
  deliverableDateChanges,
  deliverables,
  goalDateChanges,
  goals,
  taskMoves,
  tasks,
} from "./schema.ts";

type Table = RecordedRow["table"];

const TABLES: Record<Table, SQLiteTable & { id: SQLiteColumn }> = {
  goals,
  goalDateChanges,
  deliverables,
  deliverableDateChanges,
  tasks,
  taskMoves,
};

/** Saves a row with the id that it has. Only undoing gives a row an id, which is its own old one. */
export function insertPlanRow(db: Queryable, table: Table, row: PlanRow): void {
  db.insert(TABLES[table]).values(row).run();
}

/** Sets each column that `row` has. */
export function setPlanRow(db: Queryable, table: Table, id: number, row: PlanRow): void {
  db.update(TABLES[table]).set(row).where(eq(TABLES[table].id, id)).run();
}

export function deletePlanRow(db: Queryable, table: Table, id: number): void {
  db.delete(TABLES[table]).where(eq(TABLES[table].id, id)).run();
}
