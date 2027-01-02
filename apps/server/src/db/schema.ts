// drizzle-kit loads this file by itself to write a migration, so it imports
// only types from @enzo/shared.
import type { Day, RecordedRow } from "@enzo/shared";
import { sql } from "drizzle-orm";
import {
  check,
  customType,
  integer,
  real,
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
 * here how far it has got when nothing else in the data says so, so that it can
 * catch up after the Mac Studio was off.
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

/** A stretch of work, as times only. A session with no end is running. */
export const workSessions = sqliteTable(
  "work_sessions",
  {
    id: id(),
    startedAt: moment("started_at").notNull(),
    endedAt: moment("ended_at"),
  },
  (table) => [
    check("work_sessions_end_on_or_after_start", sql`${table.endedAt} >= ${table.startedAt}`),
  ],
);

/** The weekly hours target from a day on, one row for each time it changed. No hours means no target. */
export const hoursTargets = sqliteTable(
  "hours_targets",
  {
    id: id(),
    hoursPerWeek: real("hours_per_week"),
    appliesFrom: day("applies_from").notNull(),
  },
  (table) => [
    uniqueIndex("hours_targets_applies_from").on(table.appliesFrom),
    // HoursTargetSchema in @enzo/shared has these limits too.
    check("hours_targets_hours", sql`${table.hoursPerWeek} > 0 and ${table.hoursPerWeek} <= 168`),
  ],
);

export const stressRatings = sqliteTable(
  "stress_ratings",
  {
    id: id(),
    level: integer("level").notNull(),
    ratedAt: moment("rated_at").notNull(),
    note: text("note"),
  },
  (table) => [
    // StressRatingSchema in @enzo/shared has these limits too. An integer
    // column keeps 2.5 as it is, so the type is checked as well.
    check(
      "stress_ratings_level",
      sql`${table.level} between 1 and 5 and typeof(${table.level}) = 'integer'`,
    ),
  ],
);

/**
 * What can add to stress or relieve it. None is ever deleted: a removed one has
 * the time it was removed, and stays on the ratings that named it.
 */
export const stressContributors = sqliteTable(
  "stress_contributors",
  {
    id: id(),
    name: text("name").notNull(),
    removedAt: moment("removed_at"),
  },
  // SQLite's lower() knows only the letters A to Z. The server compares the others itself.
  (table) => [uniqueIndex("stress_contributors_name").on(sql`lower(${table.name})`)],
);

/** One row for each contributor that a rating named, with the side it is on. */
export const stressRatingContributors = sqliteTable(
  "stress_rating_contributors",
  {
    id: id(),
    ratingId: integer("rating_id")
      .notNull()
      .references(() => stressRatings.id, { onDelete: "cascade" }),
    contributorId: integer("contributor_id")
      .notNull()
      .references(() => stressContributors.id),
    // StressRatingContributorSchema in @enzo/shared lists these too.
    side: text("side", { enum: ["adding", "relieving"] }).notNull(),
  },
  (table) => [
    // So that a contributor can't be on both sides of one rating.
    uniqueIndex("stress_rating_contributors_once").on(table.ratingId, table.contributorId),
    check("stress_rating_contributors_side", sql`${table.side} in ('adding', 'relieving')`),
  ],
);

/**
 * A frozen day, week, month or quarter. It keeps its own copy of all it shows:
 * no row points at it, and it points at none. It holds the plans only. The hours
 * and the stress ratings go in `work_snapshots`.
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

/**
 * The work part of a frozen week or month: its hours, the target of the week or of
 * each week of the month, and its stress ratings. It has a table of its own, so that
 * no query of `snapshots` can give it.
 */
export const workSnapshots = sqliteTable(
  "work_snapshots",
  {
    id: id(),
    // WorkSnapshotSchema in @enzo/shared lists these too.
    kind: text("kind", { enum: ["weekly", "monthly"] }).notNull(),
    /** The first day of its period. */
    periodStart: day("period_start").notNull(),
    frozenAt: moment("frozen_at").notNull(),
    content: text("content", { mode: "json" }).$type<unknown>().notNull(),
  },
  (table) => [
    uniqueIndex("work_snapshots_kind_period").on(table.kind, table.periodStart),
    check("work_snapshots_kind", sql`${table.kind} in ('weekly', 'monthly')`),
  ],
);

export const conversations = sqliteTable("conversations", {
  id: id(),
  startedAt: moment("started_at").notNull(),
});

/** What was said in a conversation. A turn is one question, and its answer once that has ended. */
export const conversationMessages = sqliteTable(
  "conversation_messages",
  {
    id: id(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    /** From 1. */
    turn: integer("turn").notNull(),
    // SavedMessageSchema in @enzo/shared lists these and the states too.
    from: text("from", { enum: ["john", "enzo"] }).notNull(),
    text: text("text").notNull(),
    source: text("source"),
    /** What became of an answer. A question has none. */
    state: text("state", { enum: ["finished", "stopped", "failed"] }),
  },
  (table) => [
    // So that two questions asked at once can't mix their answers.
    uniqueIndex("conversation_messages_place").on(table.conversationId, table.turn, table.from),
    check(
      "conversation_messages_turn",
      sql`${table.turn} >= 1 and typeof(${table.turn}) = 'integer'`,
    ),
    check("conversation_messages_from", sql`${table.from} in ('john', 'enzo')`),
    check(
      "conversation_messages_state",
      sql`${table.state} is null or ${table.state} in ('finished', 'stopped', 'failed')`,
    ),
    check(
      "conversation_messages_state_of_answers",
      sql`(${table.from} = 'john') = (${table.state} is null)`,
    ),
  ],
);

/**
 * What a finished answer proposed, one row for each change. Nothing else in the data
 * holds a change until John confirms it.
 */
export const chatChanges = sqliteTable(
  "chat_changes",
  {
    id: id(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    /** The turn of the answer, from 1. */
    turn: integer("turn").notNull(),
    /** Its place within the answer, from 0. */
    place: integer("place").notNull(),
    /** The chat tool that proposed it. */
    tool: text("tool").notNull(),
    /** What the tool was given, once checked. */
    input: text("input", { mode: "json" }).$type<unknown>().notNull(),
    summary: text("summary").notNull(),
    // ChatChangeSchema in @enzo/shared lists these too.
    state: text("state", { enum: ["waiting", "confirmed", "cancelled", "undone"] }).notNull(),
    /** When it was confirmed or cancelled. Empty while it waits, and kept when it is undone. */
    decidedAt: moment("decided_at"),
  },
  (table) => [
    uniqueIndex("chat_changes_place").on(table.conversationId, table.turn, table.place),
    check("chat_changes_turn", sql`${table.turn} >= 1 and typeof(${table.turn}) = 'integer'`),
    check(
      "chat_changes_place_whole",
      sql`${table.place} >= 0 and typeof(${table.place}) = 'integer'`,
    ),
    check(
      "chat_changes_state",
      sql`${table.state} in ('waiting', 'confirmed', 'cancelled', 'undone')`,
    ),
    check("chat_changes_decided", sql`(${table.state} = 'waiting') = (${table.decidedAt} is null)`),
  ],
);

/**
 * Every row that confirming one answer's changes added, changed or removed, as it was before
 * and after. Undoing goes by it. One row for each confirmed answer, which stays once it is undone.
 */
export const chatUndoRecords = sqliteTable(
  "chat_undo_records",
  {
    id: id(),
    conversationId: integer("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    /** The turn of the answer, from 1. */
    turn: integer("turn").notNull(),
    rows: text("rows", { mode: "json" }).$type<RecordedRow[]>().notNull(),
  },
  (table) => [
    uniqueIndex("chat_undo_records_answer").on(table.conversationId, table.turn),
    check("chat_undo_records_turn", sql`${table.turn} >= 1 and typeof(${table.turn}) = 'integer'`),
  ],
);

/**
 * One row for each call to the model. It points at no conversation, so that
 * deleting one keeps what it cost. A call that ended before the model gave its
 * counts has neither.
 */
export const tokenUses = sqliteTable(
  "token_uses",
  {
    id: id(),
    calledAt: moment("called_at").notNull(),
    model: text("model").notNull(),
    tokensIn: integer("tokens_in"),
    tokensOut: integer("tokens_out"),
  },
  (table) => [
    // TokenUseSchema in @enzo/shared has these limits too.
    check(
      "token_uses_counts",
      sql`(${table.tokensIn} is null and ${table.tokensOut} is null) or (typeof(${table.tokensIn}) = 'integer' and typeof(${table.tokensOut}) = 'integer' and ${table.tokensIn} >= 0 and ${table.tokensOut} >= 0)`,
    ),
  ],
);

/** What John has set, one row per name. What the server notes for itself goes in `app_meta`. */
export const settings = sqliteTable("settings", {
  name: text("name").primaryKey(),
  value: text("value").notNull(),
});
