import { type Deliverable, dayOf, type PlanRow, type RecordedRow } from "@enzo/shared";
import { ConflictError } from "./errors.ts";

type Table = RecordedRow["table"];

/** The rows of every table that a change of the chat can touch. */
export type PlanTables = Record<Table, readonly PlanRow[]>;

/** The tables in the order of a record. Each comes after the one that its rows point at. */
const TABLES: readonly Table[] = [
  "goals",
  "goalDateChanges",
  "deliverables",
  "deliverableDateChanges",
  "tasks",
  "taskMoves",
];

/** What a row with a title is called. A row of any other table belongs to one of these. */
const NAMES: Partial<Record<Table, string>> = {
  goals: "goal",
  deliverables: "deliverable",
  tasks: "task",
};

/** The table that a table's rows point at, and the column that holds the id there. */
const PARENTS: Partial<Record<Table, { table: Table; column: string }>> = {
  goalDateChanges: { table: "goals", column: "goalId" },
  deliverables: { table: "goals", column: "goalId" },
  deliverableDateChanges: { table: "deliverables", column: "deliverableId" },
  tasks: { table: "deliverables", column: "deliverableId" },
  taskMoves: { table: "tasks", column: "taskId" },
};

type RowsById = Record<Table, Map<number, PlanRow>>;

function byId(tables: PlanTables): RowsById {
  const index = (table: Table) => new Map(tables[table].map((row) => [Number(row.id), row]));
  return {
    goals: index("goals"),
    goalDateChanges: index("goalDateChanges"),
    deliverables: index("deliverables"),
    deliverableDateChanges: index("deliverableDateChanges"),
    tasks: index("tasks"),
    taskMoves: index("taskMoves"),
  };
}

/** Whether a row is as it was recorded. A column that the record doesn't have may hold anything. */
function isAs(recorded: PlanRow | null, row: PlanRow | undefined): boolean {
  if (recorded === null || row === undefined) {
    return recorded === null && row === undefined;
  }
  return Object.entries(recorded).every(([column, value]) => row[column] === value);
}

/** Every row that a write added, changed or removed, by table and then id. */
export function touchedRows(before: PlanTables, after: PlanTables): RecordedRow[] {
  const old = byId(before);
  const now = byId(after);
  return TABLES.flatMap((table) => {
    const ids = [...new Set([...old[table].keys(), ...now[table].keys()])].sort((a, b) => a - b);
    return ids
      .map((id): RecordedRow => {
        const [was, is] = [old[table].get(id), now[table].get(id)];
        return { table, id, before: was ?? null, after: is ?? null };
      })
      .filter((row) => !isAs(row.before, row.after ?? undefined));
  });
}

const keyOf = (table: Table, id: number) => `${table} ${id}`;

/**
 * Refuses to undo a recorded write when that would lose something done since: a recorded row
 * isn't as the write left it, a row that the write added has others pointing at it now that
 * the record doesn't have, or a date change or a move that it added has a later one after it.
 * Refuses it too when a row to put back points at one that is gone.
 */
export function refuseUndo(rows: readonly RecordedRow[], tables: PlanTables): void {
  const now = byId(tables);
  const recorded = new Map(rows.map((row) => [keyOf(row.table, row.id), row]));

  /** A goal, deliverable or task as a sentence names it, by the title it has now, or had last. */
  const named = (table: Table, id: number): string => {
    const record = recorded.get(keyOf(table, id));
    const row = now[table].get(id) ?? record?.after ?? record?.before;
    // Its title is known nowhere when it was deleted since and the write never touched it.
    return row ? `the ${NAMES[table]} "${row.title}"` : `the ${NAMES[table]} that it changed`;
  };
  /** The same for any row, which is what it belongs to when it has no title. */
  const owner = ({ table, id, before, after }: RecordedRow): string => {
    const parent = PARENTS[table];
    return NAMES[table] || !parent
      ? named(table, id)
      : named(parent.table, Number((after ?? before)?.[parent.column]));
  };

  for (const row of rows) {
    if (!isAs(row.after, now[row.table].get(row.id))) {
      throw refusal(`${owner(row)} has changed since`);
    }
  }

  const added = rows.filter(({ before }) => before === null);
  for (const { table, id } of added) {
    for (const child of TABLES) {
      const parent = PARENTS[child];
      if (parent?.table !== table) {
        continue;
      }
      const hasNew = tables[child].some(
        (row) => row[parent.column] === id && !recorded.has(keyOf(child, Number(row.id))),
      );
      if (hasNew) {
        throw refusal(
          `${named(table, id)} has ${NAMES[child] ? "something new under it" : "changed since"}`,
        );
      }
    }
  }

  // A date can be as the write left it after going to another and back. Taking only the write's
  // own row out of that history would leave one that doesn't lead to the date put back.
  for (const row of added) {
    const { table, id, after } = row;
    const parent = PARENTS[table];
    if (NAMES[table] || !parent) {
      continue;
    }
    const hasLater = tables[table].some(
      (other) =>
        other[parent.column] === after?.[parent.column] &&
        // An id is never used again, so a later row has a higher one.
        Number(other.id) > id &&
        !recorded.has(keyOf(table, Number(other.id))),
    );
    if (hasLater) {
      throw refusal(`${owner(row)} has changed since`);
    }
  }

  for (const row of rows) {
    const parent = PARENTS[row.table];
    const parentId = parent && row.before?.[parent.column];
    if (!parent || parentId == null) {
      continue;
    }
    const isThere = now[parent.table].has(Number(parentId));
    const isPutBack = recorded.get(keyOf(parent.table, Number(parentId)))?.before;
    if (!isThere && !isPutBack) {
      throw refusal(
        NAMES[row.table]
          ? `the ${NAMES[parent.table]} that ${owner(row)} was under is gone`
          : `${owner(row)} is gone`,
      );
    }
  }
}

/**
 * Whether the achieved day that undoing puts back on a recorded goal still holds, given the
 * goal's deliverables as they are then. It doesn't when one was finished since the write, on a
 * later day than that one: without the write, the goal would have been achieved anew. The goal
 * doesn't show this itself, since what the write did to it kept it from being achieved.
 */
export function keepsAchievedDay(
  { before, after }: RecordedRow,
  deliverables: readonly Pick<Deliverable, "finishedOn">[],
  writtenAt: Date,
): boolean {
  const day = before?.achievedOn;
  if (!day || !after || after.achievedOn === day) {
    return true;
  }
  // Days written as YYYY-MM-DD sort as text.
  return !deliverables.some(
    ({ finishedOn }) => finishedOn !== null && finishedOn > day && finishedOn >= dayOf(writtenAt),
  );
}

function refusal(why: string): ConflictError {
  return new ConflictError(`Can't undo: ${why}.`);
}
