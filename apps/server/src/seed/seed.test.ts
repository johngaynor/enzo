import {
  type ChatCost,
  DailySnapshotContentSchema,
  type DailySnapshotDays,
  type DeliverableWithState,
  dayOf,
  type Export,
  type GoalWithStatus,
  MAX_TURNS,
  type MonthlySnapshotMonths,
  NewTaskSchema,
  type QuarterlySnapshotQuarters,
  type Snapshot,
  type Task,
  type TaskWithHistory,
  type WeeklySnapshotWeeks,
  WeeklySnapshotWorkSchema,
} from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { addConversation, addQuestion } from "../db/conversations.ts";
import { readEveryTable } from "../db/export.ts";
import { addGoal } from "../db/goals.ts";
import { setMeta } from "../db/meta.ts";
import type { Db } from "../db/open.ts";
import { addSnapshot, readDailyContent } from "../db/snapshots.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { buildTestApp, listTables, openTestDatabase, TEST_NOW } from "../testApp.ts";
import { seed } from "./seed.ts";

const TODAY = dayOf(TEST_NOW);

/** The one table that the seed leaves empty. Remove this once a job writes there. */
const LEFT_EMPTY = "app_meta";

/**
 * What the seed left empty: a table with no row, or a column, as
 * `table.column`, that is null in every row. It asks the database itself, so a
 * new table or column is missing here until the seed fills it.
 */
function missingFromSeed(db: Db): string[] {
  return listTables(db)
    .filter((table) => table !== LEFT_EMPTY)
    .flatMap((table) => {
      const rows = db.$client.prepare(`select * from "${table}"`).all() as Record<
        string,
        unknown
      >[];
      if (rows.length === 0) {
        return [`${table} has no row`];
      }
      const columns = db.$client.pragma(`table_info("${table}")`) as { name: string }[];
      return columns
        .filter(({ name }) => rows.every((row) => row[name] === null))
        .map(({ name }) => `${table}.${name}`);
    })
    .sort();
}

describe("seed", () => {
  it("leaves a goal, a deliverable and a task in every state, which the API can give", async () => {
    const db = openTestDatabase();
    const counts = seed(db, TEST_NOW);
    const { app } = await buildTestApp({ db });
    const get = async <T>(url: string): Promise<T> => {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode, url).toBe(200);
      return response.json();
    };

    const goals = await get<GoalWithStatus[]>("/api/goals");
    expect(goals.length).toBeGreaterThanOrEqual(4);
    expect(new Set(goals.map(({ status }) => status))).toEqual(
      new Set(["active", "achieved", "dropped", "missed"]),
    );
    expect(goals.some(({ status, targetDate }) => status === "active" && targetDate > TODAY)).toBe(
      true,
    );
    expect(goals.some(({ why }) => why !== null)).toBe(true);

    const deliverables = await get<DeliverableWithState[]>("/api/deliverables");
    expect(deliverables.length).toBeGreaterThanOrEqual(8);
    expect(new Set(deliverables.map(({ state }) => state))).toEqual(
      new Set(["finished", "overdue", "in_progress", "upcoming"]),
    );
    expect(deliverables.some(({ notes }) => notes !== null)).toBe(true);

    const today = await get<TaskWithHistory[]>(`/api/tasks?day=${TODAY}`);
    expect(today.length).toBeGreaterThanOrEqual(5);
    expect(today.some(({ doneOn }) => doneOn === TODAY)).toBe(true);
    expect(today.some(({ doneOn }) => doneOn === null)).toBe(true);
    expect(await get<Task[]>("/api/tasks?unplanned=true")).not.toEqual([]);

    const saved = await get<Export>("/api/export");
    const daysAhead = saved.tasks.flatMap(({ day }) => (day !== null && day > TODAY ? [day] : []));
    expect(new Set(daysAhead).size).toBeGreaterThanOrEqual(3);
    expect(saved.tasks.some(({ deliverableId }) => deliverableId !== null)).toBe(true);
    expect(saved.tasks.some(({ deliverableId }) => deliverableId === null)).toBe(true);
    expect(saved.taskMoves.some(({ reason, toDay }) => reason === "by_hand" && toDay)).toBe(true);
    expect(saved.goalDateChanges).not.toEqual([]);
    expect(saved.deliverableDateChanges).not.toEqual([]);
    expect(saved.settings).toEqual([
      { name: "show-carry-over-count", value: "on" },
      { name: "use-ai", value: "on" },
      { name: "show-work", value: "on" },
      { name: "show-mentals", value: "on" },
      { name: "ai-monthly-limit", value: "5" },
      { name: "chat-model", value: "claude-sonnet-5-6" },
    ]);

    expect(counts).toEqual({
      goals: saved.goals.length,
      deliverables: saved.deliverables.length,
      tasks: saved.tasks.length,
      snapshots: saved.snapshots.length,
    });
    expect(saved.snapshots.length).toBeGreaterThan(120);
    const daysPlanned = saved.snapshots.filter(
      ({ kind, content }) =>
        kind === "daily" && DailySnapshotContentSchema.parse(content).counts.planned > 0,
    );
    expect(daysPlanned.length).toBeGreaterThan(60);
    expect(saved.taskMoves.some(({ reason }) => reason === "carry_over")).toBe(true);
    expect(today.some(({ carryOverCount, doneOn }) => carryOverCount > 0 && doneOn === null)).toBe(
      true,
    );

    const { days } = await get<DailySnapshotDays>("/api/snapshots/daily");
    const { weeks } = await get<WeeklySnapshotWeeks>("/api/snapshots/weekly");
    const { months } = await get<MonthlySnapshotMonths>("/api/snapshots/monthly");
    const { quarters } = await get<QuarterlySnapshotQuarters>("/api/snapshots/quarterly");
    for (const [kind, [newest]] of Object.entries({
      daily: days,
      weekly: weeks,
      monthly: months,
      quarterly: quarters,
    })) {
      expect(newest, kind).toBeDefined();
      const found = await get<Snapshot>(`/api/snapshots/${kind}/${newest}`);
      expect(found.periodStart).toBe(newest);
    }

    // The seeded calls are all of this month. One went to a model with no price, which Settings names.
    // The rest are counted to the last token, since the one call to Haiku costs far less than a cent.
    expect(await get<ChatCost>("/api/chat/cost")).toEqual({
      dollars: expect.closeTo(0.219085, 7),
      unpricedModels: ["made-up-model"],
    });
    await app.close();
  });

  it.each([
    { when: "9 in the morning", now: TEST_NOW },
    { when: "9 in the morning on the first day of a quarter", now: new Date(2027, 3, 1, 9, 0) },
    { when: "half past midnight", now: new Date(2027, 2, 10, 0, 30) },
  ])("leaves what the server would have saved by itself, at $when", ({ now }) => {
    const db = openTestDatabase();
    seed(db, now);
    const seeded = readEveryTable(db);

    expect(new Set(seeded.snapshots.map(({ kind }) => kind))).toEqual(
      new Set(["daily", "weekly", "monthly", "quarterly"]),
    );
    const carriedOver = seeded.taskMoves.filter(({ reason }) => reason === "carry_over");
    expect(carriedOver).not.toEqual([]);
    // Each was carried over on the day it went to, and not all of them at the end.
    expect(carriedOver.map(({ movedAt }) => dayOf(new Date(movedAt)))).toEqual(
      carriedOver.map(({ toDay }) => toDay),
    );
    expect(seeded.taskMoves.filter(({ movedAt }) => movedAt > now.toISOString())).toEqual([]);

    const started = seeded.conversations.map(({ startedAt }) => startedAt);
    expect(started.filter((moment) => moment > now.toISOString())).toEqual([]);
    expect(started.map((moment) => dayOf(new Date(moment)))).toContain(dayOf(now));
    // One that is full, which the Chat screen shows differently.
    expect(Math.max(...seeded.conversationMessages.map(({ turn }) => turn))).toBe(MAX_TURNS);
    // An answer with a label and with bold text in a row, which it shows differently too.
    expect(
      seeded.conversationMessages.some(
        ({ text }) => /^\*\*[^*]+\*\*$/m.test(text) && /^- .*\*\*[^*]+\*\*/m.test(text),
      ),
    ).toBe(true);
    // And one with a heading and a numbered list.
    expect(
      seeded.conversationMessages.some(({ text }) => /^## /m.test(text) && /^1\. /m.test(text)),
    ).toBe(true);
    // A proposed change in each state, and only the last answer's waits.
    expect(seeded.chatChanges.map(({ turn, state }) => [turn, state])).toEqual([
      [1, "confirmed"],
      [2, "cancelled"],
      [3, "undone"],
      [4, "waiting"],
    ]);
    // The undone one keeps its record, so the confirmed one's is looked for by its own answer.
    expect(
      seeded.chatChanges.map(({ conversationId, turn }) =>
        seeded.chatUndoRecords.some(
          (record) => record.conversationId === conversationId && record.turn === turn,
        ),
      ),
    ).toEqual([true, false, true, false]);
    // Only the confirmed one is on a list.
    expect(
      seeded.chatChanges.map(({ input }) => {
        const proposed = NewTaskSchema.parse(input);
        return seeded.tasks.some(({ title }) => title === proposed.title);
      }),
    ).toEqual([true, false, false, false]);
    // Calls of today to each model with a price and to one with none, so that the month has them
    // on its first day too.
    const calledToday = seeded.tokenUses.filter(
      ({ calledAt }) => dayOf(new Date(calledAt)) === dayOf(now),
    );
    expect(new Set(calledToday.map(({ model }) => model))).toEqual(
      new Set([
        "Claude (claude-sonnet-5-6)",
        "Claude (claude-opus-5-6)",
        "Claude (claude-haiku-5-5)",
        "Claude (made-up-model)",
      ]),
    );

    runCatchUp(db, now);
    expect(readEveryTable(db)).toEqual(seeded);
  });

  it("fills every table and every column", () => {
    const db = openTestDatabase();
    seed(db, TEST_NOW);

    // A change that fails here adds what is named to the data in seed.ts.
    expect(missingFromSeed(db)).toEqual([]);
  });

  it("is caught when it leaves a new table or a new column empty", () => {
    const db = openTestDatabase();
    seed(db, TEST_NOW);
    db.$client.exec("create table made_up_things (id integer primary key)");
    db.$client.exec("alter table goals add column made_up_column text");

    expect(missingFromSeed(db)).toEqual(["goals.made_up_column", "made_up_things has no row"]);
  });

  it("works each past weekday, rates its stress, changes the hours target once, ends a session today, and is clocked in now", () => {
    const db = openTestDatabase();
    // A Thursday. The day 90 days before it is a Friday, and the one 10 days before it a Monday.
    seed(db, new Date(2027, 3, 1, 9, 0));
    const {
      workSessions,
      stressRatings,
      stressContributors,
      stressRatingContributors,
      hoursTargets,
    } = readEveryTable(db);

    const sessions: { startedAt: string; endedAt: string | null }[] = [];
    const ratedAt: string[] = [];
    for (let offset = 0; offset < 120; offset += 1) {
      const at = (hour: number, minute: number) =>
        new Date(2026, 11, 2 + offset, hour, minute).toISOString();
      const weekday = new Date(2026, 11, 2 + offset).getDay();
      if (weekday !== 0 && weekday !== 6) {
        sessions.push({ startedAt: at(9, 0), endedAt: at(12, 30) });
        sessions.push({ startedAt: at(13, 15), endedAt: at(17, 0) });
        ratedAt.push(at(17, 0));
      }
    }
    const today = (hour: number, minute: number) =>
      new Date(2027, 3, 1, hour, minute).toISOString();
    sessions.push({ startedAt: today(5, 30), endedAt: today(7, 0) });
    sessions.push({ startedAt: today(7, 45), endedAt: null });
    ratedAt.push(today(6, 10), today(7, 25), today(8, 40));
    expect(workSessions.map(({ startedAt, endedAt }) => ({ startedAt, endedAt }))).toEqual(
      sessions,
    );
    expect(stressRatings.map((rating) => rating.ratedAt)).toEqual(ratedAt);
    expect(new Set(stressRatings.map(({ level }) => level))).toEqual(new Set([1, 2, 3, 4, 5]));
    expect(stressRatings.some(({ note }) => note !== null)).toBe(true);
    expect(stressRatings.some(({ note }) => note === null)).toBe(true);
    // Today's: one with only a level, one with a note, and one with a contributor on each side.
    const nameOf = (id: number) => stressContributors.find((one) => one.id === id)?.name;
    expect(
      stressRatings.slice(-3).map(({ id, level, note }) => ({
        level,
        note,
        contributors: stressRatingContributors
          .filter(({ ratingId }) => ratingId === id)
          .map(({ side, contributorId }) => `${side} ${nameOf(contributorId)}`),
      })),
    ).toEqual([
      { level: 2, note: null, contributors: [] },
      { level: 4, note: "Two calls ran over", contributors: [] },
      { level: 3, note: null, contributors: ["adding Work", "relieving Training"] },
    ]);
    expect(
      hoursTargets.map(({ hoursPerWeek, appliesFrom }) => ({ hoursPerWeek, appliesFrom })),
    ).toEqual([
      { hoursPerWeek: 40, appliesFrom: "2026-12-28" },
      { hoursPerWeek: 36, appliesFrom: "2027-03-22" },
    ]);
  });

  it("gives ratings contributors on both sides, on one and on none, and removes one that only older ratings name", () => {
    const db = openTestDatabase();
    seed(db, TEST_NOW);
    const { stressRatings, stressContributors, stressRatingContributors } = readEveryTable(db);

    const kinds = stressRatings.map(({ id }) => {
      const sides = stressRatingContributors.filter(({ ratingId }) => ratingId === id);
      return ["adding", "relieving"].filter((side) => sides.some((link) => link.side === side));
    });
    expect(new Set(kinds.map((sides) => sides.join(" and ")))).toEqual(
      new Set(["adding and relieving", "adding", "relieving", ""]),
    );

    expect(stressContributors.map(({ name }) => name)).toEqual([
      ...["Work", "Training", "Sleep", "Food", "Family", "Friends", "Money", "Health"],
      "Commute",
    ]);
    const removed = stressContributors.filter(({ removedAt }) => removedAt !== null);
    expect(removed.map(({ name }) => name)).toEqual(["Commute"]);
    const removedAt = removed[0]?.removedAt ?? "";
    expect(dayOf(new Date(removedAt))).toBe("2027-02-08");
    const named = stressRatings.filter(({ id }) =>
      stressRatingContributors.some(
        (link) => link.ratingId === id && link.contributorId === removed[0]?.id,
      ),
    );
    expect(named).not.toEqual([]);
    expect(named.filter(({ ratedAt }) => ratedAt >= removedAt)).toEqual([]);
  });

  it.each([
    // The day 120 days before is a Sunday, so the week of it has no weekday in the history.
    { when: "a Monday", now: new Date(2027, 2, 8, 9, 0), weeksWithNone: 1 },
    { when: "a Wednesday", now: TEST_NOW, weeksWithNone: 0 },
  ])("names no contributor in the oldest frozen week with ratings, on $when", (row) => {
    const db = openTestDatabase();
    seed(db, row.now);
    const weeks = readEveryTable(db)
      .workSnapshots.filter(({ kind }) => kind === "weekly")
      .sort((a, b) => a.periodStart.localeCompare(b.periodStart))
      .map(({ content }) => WeeklySnapshotWorkSchema.parse(content).ratings);

    const oldest = weeks.findIndex((ratings) => ratings.length > 0);
    expect(oldest).toBe(row.weeksWithNone);
    const namedIn = (index: number) =>
      weeks[index]?.flatMap(({ adding, relieving }) => [...adding, ...relieving]);
    expect(namedIn(oldest)).toEqual([]);
    expect(namedIn(oldest + 1)).not.toEqual([]);
  });

  it("replaces what is there, so that a second run leaves the same rows and ids as one", () => {
    const once = openTestDatabase();
    seed(once, TEST_NOW);
    const expected = readEveryTable(once);
    expect(expected.goals).not.toEqual([]);

    const twice = openTestDatabase();
    seed(twice, TEST_NOW);
    setMeta(twice, "made-up", "value");
    addSnapshot(twice, "daily", TODAY, TEST_NOW.toISOString(), readDailyContent(twice, TODAY));
    addGoal(twice, { title: "Learn to sail", targetDate: TODAY });
    const at = TEST_NOW.toISOString();
    addQuestion(twice, addConversation(twice, at).id, 1, "What is left?");
    addTokenUse(twice, { calledAt: at, model: "Made up", tokensIn: 1200, tokensOut: 34 });
    seed(twice, TEST_NOW);

    expect(readEveryTable(twice)).toEqual(expected);
  });
});
