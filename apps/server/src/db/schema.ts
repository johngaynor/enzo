// drizzle-kit loads this file by itself to write a migration, so it imports
// only types from @enzo/shared.
import type { Day } from "@enzo/shared";
import { sql } from "drizzle-orm";
import {
  check,
  customType,
  integer,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/** An id that SQLite hands out. It never gives out a deleted row's id again, since a snapshot may still hold it. */
const id = () => integer("id").primaryKey({ autoIncrement: true });

/** A calendar day, as text in the form 2027-03-10. */
const day = (name: string) => text(name).$type<Day>();

/**
 * A moment: whole milliseconds in the database, and in code the ISO string
 * that travels over the API. Save one with `now.toISOString()`. Text in any
 * other form is refused, so that a day can't pass for a moment.
 */
const moment = customType<{ data: string; driverData: number }>({
  dataType: () => "integer",
  toDriver(value) {
    const date = new Date(value);
    if (Number.isNaN(date.getTime()) || date.toISOString() !== value) {
      throw new Error(`Not a moment in the form that toISOString() gives: ${value}`);
    }
    return date.getTime();
  },
  fromDriver: (value) => new Date(value).toISOString(),
});

/**
 * Small facts the server keeps about itself, one row per name. A job records
 * here how far it has got, such as the last day it carried over, so that it
 * can catch up after the Mac Studio was off.
 */
export const appMeta = sqliteTable("app_meta", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
});

/** Whether a goal is active, achieved, missed or dropped is worked out, and not stored. */
export const goals = sqliteTable("goals", {
  id: id(),
  title: text("title").notNull(),
  why: text("why"),
  targetDate: day("target_date").notNull(),
  droppedAt: moment("dropped_at"),
  achievedOn: day("achieved_on"),
});

/** One row for each time a goal's target date was changed. */
export const goalDateChanges = sqliteTable("goal_date_changes", {
  id: id(),
  goalId: integer("goal_id")
    .notNull()
    .references(() => goals.id, { onDelete: "cascade" }),
  oldDate: day("old_date").notNull(),
  newDate: day("new_date").notNull(),
  changedAt: moment("changed_at").notNull(),
});

export const deliverables = sqliteTable(
  "deliverables",
  {
    id: id(),
    goalId: integer("goal_id")
      .notNull()
      .references(() => goals.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    startDate: day("start_date").notNull(),
    dueDate: day("due_date").notNull(),
    finishedOn: day("finished_on"),
    notes: text("notes"),
  },
  (table) => [
    check("deliverables_due_on_or_after_start", sql`${table.dueDate} >= ${table.startDate}`),
  ],
);

/** One row for each time a deliverable's due date was changed. */
export const deliverableDateChanges = sqliteTable("deliverable_date_changes", {
  id: id(),
  deliverableId: integer("deliverable_id")
    .notNull()
    .references(() => deliverables.id, { onDelete: "cascade" }),
  oldDate: day("old_date").notNull(),
  newDate: day("new_date").notNull(),
  changedAt: moment("changed_at").notNull(),
});

/** A task with no day is unplanned. It outlives its deliverable. */
export const tasks = sqliteTable(
  "tasks",
  {
    id: id(),
    title: text("title").notNull(),
    day: day("day"),
    deliverableId: integer("deliverable_id").references(() => deliverables.id, {
      onDelete: "set null",
    }),
    /** The day it counts for, which may not be the day it was checked off. */
    doneOn: day("done_on"),
    /** Its place within its day, from 0. It isn't unique, so that a reorder can go one row at a time. */
    position: integer("position").notNull(),
  },
  (table) => [
    // An integer column keeps 1.5 as it is, so the type is checked too.
    check(
      "tasks_position_whole",
      sql`${table.position} >= 0 and typeof(${table.position}) = 'integer'`,
    ),
  ],
);

/** One row for each time a task went to another day. An empty day means unplanned. */
export const taskMoves = sqliteTable(
  "task_moves",
  {
    id: id(),
    taskId: integer("task_id")
      .notNull()
      .references(() => tasks.id, { onDelete: "cascade" }),
    fromDay: day("from_day"),
    toDay: day("to_day"),
    // TaskMoveSchema in @enzo/shared lists these too.
    reason: text("reason", { enum: ["carry_over", "by_hand"] }).notNull(),
    movedAt: moment("moved_at").notNull(),
  },
  (table) => [
    check("task_moves_has_a_day", sql`${table.fromDay} is not null or ${table.toDay} is not null`),
    check("task_moves_reason", sql`${table.reason} in ('carry_over', 'by_hand')`),
  ],
);

/**
 * A frozen day, week, month or quarter. It keeps its own copy of all it shows:
 * no row points at it, and it points at none.
 */
export const snapshots = sqliteTable(
  "snapshots",
  {
    id: id(),
    kind: text("kind", { enum: ["daily", "weekly", "monthly", "quarterly"] }).notNull(),
    /** The first day of its period. */
    periodStart: day("period_start").notNull(),
    frozenAt: moment("frozen_at").notNull(),
    content: text("content", { mode: "json" }).$type<unknown>().notNull(),
  },
  (table) => [
    uniqueIndex("snapshots_kind_period").on(table.kind, table.periodStart),
    check("snapshots_kind", sql`${table.kind} in ('daily', 'weekly', 'monthly', 'quarterly')`),
  ],
);

/** What John has set, one row per name. What the server notes for itself goes in `app_meta`. */
export const settings = sqliteTable("settings", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
});
