import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { runMigrations } from "../db/migrate.ts";
import { type Db, openDatabase } from "../db/open.ts";
import { buildTestApp, listTables, TEST_NOW } from "../testApp.ts";

const MOMENT = "2027-03-10T09:00:00.123Z";

/** The stress contributors that the migration puts in every new database. */
const STARTING_CONTRIBUTORS = [
  "Work",
  "Training",
  "Sleep",
  "Food",
  "Family",
  "Friends",
  "Money",
  "Health",
].map((name, index) => ({ id: index + 1, name, removedAt: null }));

/** Adds made-up rows to every table, with SQL, since only db/ may import Drizzle. */
function addRowsToEveryTable(db: Db): void {
  const at = Date.parse(MOMENT);
  const add = (sql: string, ...values: unknown[]) => db.$client.prepare(sql).run(...values);

  add(
    "insert into goals (title, why, target_date, dropped_at, achieved_on) values (?, ?, ?, ?, ?)",
    ...["Run a marathon", "To feel strong", "2027-10-17", at, "2027-10-16"],
  );
  add("insert into goals (title, target_date) values (?, ?)", "Learn to sail", "2027-08-01");
  add(
    "insert into goal_date_changes (goal_id, old_date, new_date, changed_at) values (?, ?, ?, ?)",
    ...[1, "2027-10-10", "2027-10-17", at],
  );
  add(
    "insert into deliverables (goal_id, title, start_date, due_date, finished_on, notes) values (?, ?, ?, ?, ?, ?)",
    ...[1, "Finish a 10 km race", "2027-03-01", "2027-04-30", "2027-04-28", "By the river"],
  );
  add(
    "insert into deliverable_date_changes (deliverable_id, old_date, new_date, changed_at) values (?, ?, ?, ?)",
    ...[1, "2027-04-23", "2027-04-30", at],
  );
  add(
    "insert into tasks (title, day, deliverable_id, done_on, position) values (?, ?, ?, ?, ?)",
    ...["Run 5 km", "2027-03-10", 1, "2027-03-10", 3],
  );
  add(
    "insert into task_moves (task_id, from_day, to_day, reason, moved_at) values (?, ?, ?, ?, ?)",
    ...[1, "2027-03-09", "2027-03-10", "carry_over", at],
  );
  add("insert into work_sessions (started_at, ended_at) values (?, ?)", at, at + 3_600_000);
  add("insert into hours_targets (hours_per_week, applies_from) values (?, ?)", 37.5, "2027-03-08");
  add(
    "insert into stress_ratings (level, rated_at, note) values (?, ?, ?)",
    ...[4, at, "Three calls in a row"],
  );
  // Beside the eight that the migration puts in.
  add("insert into stress_contributors (name, removed_at) values (?, ?)", "Commute", at);
  for (const [contributorId, side] of [
    [9, "adding"],
    [2, "relieving"],
  ]) {
    add(
      "insert into stress_rating_contributors (rating_id, contributor_id, side) values (?, ?, ?)",
      ...[1, contributorId, side],
    );
  }
  add(
    "insert into snapshots (kind, period_start, frozen_at, content) values (?, ?, ?, ?)",
    ...["weekly", "2027-03-08", at, '{"goals":[{"id":1,"title":"Run a marathon"}],"note":null}'],
  );
  add(
    "insert into work_snapshots (kind, period_start, frozen_at, content) values (?, ?, ?, ?)",
    ...["weekly", "2027-03-08", at, '{"workedMs":3600000,"hoursTarget":null}'],
  );
  add("insert into conversations (started_at) values (?)", at);
  add(
    'insert into conversation_messages (conversation_id, turn, "from", text, source, state) values (?, ?, ?, ?, ?, ?)',
    ...[1, 1, "enzo", "Two are left.", "From: your goals", "finished"],
  );
  add(
    "insert into chat_changes (conversation_id, turn, place, tool, input, summary, state, decided_at) values (?, ?, ?, ?, ?, ?, ?, ?)",
    ...[1, 1, 0, "create_task", '{"title":"Run 5 km"}', "Add a task", "confirmed", at],
  );
  add(
    "insert into chat_undo_records (conversation_id, turn, rows) values (?, ?, ?)",
    ...[1, 1, '[{"table":"tasks","id":1,"before":null,"after":{"id":1,"day":null}}]'],
  );
  add(
    "insert into token_uses (called_at, model, tokens_in, tokens_out) values (?, ?, ?, ?)",
    ...[at, "Made up", 1200, 34],
  );
  add("insert into settings (name, value) values (?, ?)", "week-starts-on", "monday");
  add("insert into app_meta (key, value) values (?, ?)", "carried-over-through", "2027-03-09");
}

function camelCase(name: string): string {
  return name.replace(/_([a-z])/g, (_match, letter: string) => letter.toUpperCase());
}

/**
 * What the database has and the export lacks: a table, a column as
 * `table.column`, or a table with no row, since its columns can't be checked.
 * The response schema drops what it doesn't name without a word, so this asks
 * the database itself. A new table needs a row in `addRowsToEveryTable`.
 */
function missingFromExport(db: Db, body: Record<string, Record<string, unknown>[]>): string[] {
  return listTables(db)
    .flatMap((table) => {
      const list = camelCase(table);
      const rows = body[list];
      if (!rows) {
        return [list];
      }
      if (rows.length === 0) {
        return [`${list} has no row`];
      }
      const columns = db.$client.pragma(`table_info(${table})`) as { name: string }[];
      return columns
        .map((column) => camelCase(column.name))
        .filter((column) => !rows.every((row) => Object.hasOwn(row, column)))
        .map((column) => `${list}.${column}`);
    })
    .sort();
}

describe("GET /api/export", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("is a file named for the local date", async () => {
    // Half past midnight in Auckland is still the day before in UTC.
    vi.stubEnv("TZ", "Pacific/Auckland");
    const now = new Date(2027, 2, 10, 0, 30);
    expect(now.toISOString()).toMatch(/^2027-03-09/);

    const { app } = await buildTestApp({ now: () => now });
    const response = await app.inject({ method: "GET", url: "/api/export" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["content-type"]).toMatch(/^application\/json/);
    expect(response.headers["content-disposition"]).toBe(
      'attachment; filename="enzo-export-2027-03-10.json"',
    );
    await app.close();
  });

  it("holds every row and column of every table", async () => {
    const db = openDatabase(join(mkdtempSync(join(tmpdir(), "enzo-export-")), "enzo.db"));
    runMigrations(db);
    addRowsToEveryTable(db);
    const { app } = await buildTestApp({ db });
    const body = (await app.inject({ method: "GET", url: "/api/export" })).json();

    expect(body).toEqual({
      exportedAt: TEST_NOW.toISOString(),
      goals: [
        {
          id: 1,
          title: "Run a marathon",
          why: "To feel strong",
          targetDate: "2027-10-17",
          droppedAt: MOMENT,
          achievedOn: "2027-10-16",
        },
        {
          id: 2,
          title: "Learn to sail",
          why: null,
          targetDate: "2027-08-01",
          droppedAt: null,
          achievedOn: null,
        },
      ],
      goalDateChanges: [
        { id: 1, goalId: 1, oldDate: "2027-10-10", newDate: "2027-10-17", changedAt: MOMENT },
      ],
      deliverables: [
        {
          id: 1,
          goalId: 1,
          title: "Finish a 10 km race",
          startDate: "2027-03-01",
          dueDate: "2027-04-30",
          finishedOn: "2027-04-28",
          notes: "By the river",
        },
      ],
      deliverableDateChanges: [
        {
          id: 1,
          deliverableId: 1,
          oldDate: "2027-04-23",
          newDate: "2027-04-30",
          changedAt: MOMENT,
        },
      ],
      tasks: [
        {
          id: 1,
          title: "Run 5 km",
          day: "2027-03-10",
          deliverableId: 1,
          doneOn: "2027-03-10",
          position: 3,
        },
      ],
      taskMoves: [
        {
          id: 1,
          taskId: 1,
          fromDay: "2027-03-09",
          toDay: "2027-03-10",
          reason: "carry_over",
          movedAt: MOMENT,
        },
      ],
      workSessions: [{ id: 1, startedAt: MOMENT, endedAt: "2027-03-10T10:00:00.123Z" }],
      hoursTargets: [{ id: 1, hoursPerWeek: 37.5, appliesFrom: "2027-03-08" }],
      stressRatings: [{ id: 1, level: 4, ratedAt: MOMENT, note: "Three calls in a row" }],
      stressContributors: [...STARTING_CONTRIBUTORS, { id: 9, name: "Commute", removedAt: MOMENT }],
      stressRatingContributors: [
        { id: 1, ratingId: 1, contributorId: 9, side: "adding" },
        { id: 2, ratingId: 1, contributorId: 2, side: "relieving" },
      ],
      snapshots: [
        {
          id: 1,
          kind: "weekly",
          periodStart: "2027-03-08",
          frozenAt: MOMENT,
          content: { goals: [{ id: 1, title: "Run a marathon" }], note: null },
        },
      ],
      workSnapshots: [
        {
          id: 1,
          kind: "weekly",
          periodStart: "2027-03-08",
          frozenAt: MOMENT,
          content: { workedMs: 3_600_000, hoursTarget: null },
        },
      ],
      conversations: [{ id: 1, startedAt: MOMENT }],
      conversationMessages: [
        {
          id: 1,
          conversationId: 1,
          turn: 1,
          from: "enzo",
          text: "Two are left.",
          source: "From: your goals",
          state: "finished",
        },
      ],
      chatChanges: [
        {
          id: 1,
          conversationId: 1,
          turn: 1,
          place: 0,
          tool: "create_task",
          input: { title: "Run 5 km" },
          summary: "Add a task",
          state: "confirmed",
          decidedAt: MOMENT,
        },
      ],
      chatUndoRecords: [
        {
          id: 1,
          conversationId: 1,
          turn: 1,
          rows: [{ table: "tasks", id: 1, before: null, after: { id: 1, day: null } }],
        },
      ],
      tokenUses: [{ id: 1, calledAt: MOMENT, model: "Made up", tokensIn: 1200, tokensOut: 34 }],
      settings: [{ name: "week-starts-on", value: "monday" }],
      appMeta: [{ key: "carried-over-through", value: "2027-03-09" }],
    });
    expect(missingFromExport(db, body)).toEqual([]);
    await app.close();
  });

  it("holds an unfinished task from a past day carried over, with no job run", async () => {
    const { app, db } = await buildTestApp({ now: () => new Date(2027, 2, 13, 9, 0) });
    db.$client
      .prepare("insert into tasks (title, day, position) values (?, ?, ?)")
      .run("Run 5 km", "2027-03-10", 0);
    const body = (await app.inject({ method: "GET", url: "/api/export" })).json();

    expect(body.tasks).toEqual([expect.objectContaining({ id: 1, day: "2027-03-13" })]);
    expect(body.taskMoves).toEqual([
      expect.objectContaining({ fromDay: "2027-03-10", toDay: "2027-03-11" }),
      expect.objectContaining({ fromDay: "2027-03-11", toDay: "2027-03-12" }),
      expect.objectContaining({ fromDay: "2027-03-12", toDay: "2027-03-13" }),
    ]);
    await app.close();
  });

  it("holds an empty list for a table with no rows, and the contributors that a new database has", async () => {
    const { app, db } = await buildTestApp();
    const body = (await app.inject({ method: "GET", url: "/api/export" })).json();

    expect(body).toEqual({
      exportedAt: TEST_NOW.toISOString(),
      goals: [],
      goalDateChanges: [],
      deliverables: [],
      deliverableDateChanges: [],
      tasks: [],
      taskMoves: [],
      workSessions: [],
      hoursTargets: [],
      stressRatings: [],
      stressContributors: STARTING_CONTRIBUTORS,
      stressRatingContributors: [],
      snapshots: [],
      workSnapshots: [],
      conversations: [],
      conversationMessages: [],
      chatChanges: [],
      chatUndoRecords: [],
      tokenUses: [],
      settings: [],
      appMeta: [],
    });
    // The check on columns can't pass without a row to look at.
    expect(missingFromExport(db, body)).toEqual([
      "appMeta has no row",
      "chatChanges has no row",
      "chatUndoRecords has no row",
      "conversationMessages has no row",
      "conversations has no row",
      "deliverableDateChanges has no row",
      "deliverables has no row",
      "goalDateChanges has no row",
      "goals has no row",
      "hoursTargets has no row",
      "settings has no row",
      "snapshots has no row",
      "stressRatingContributors has no row",
      "stressRatings has no row",
      "taskMoves has no row",
      "tasks has no row",
      "tokenUses has no row",
      "workSessions has no row",
      "workSnapshots has no row",
    ]);
    await app.close();
  });

  it("is caught when it lacks a table or a column that the database has", async () => {
    const { app, db } = await buildTestApp();
    addRowsToEveryTable(db);
    db.$client.exec("create table made_up_things (id integer primary key)");
    db.$client.exec("alter table goals add column made_up_column text");
    const body = (await app.inject({ method: "GET", url: "/api/export" })).json();

    expect(missingFromExport(db, body)).toEqual(["goals.madeUpColumn", "madeUpThings"]);
    await app.close();
  });
});
