import {
  DailySnapshotContentSchema,
  type DailySnapshotDays,
  type DeliverableWithState,
  dayOf,
  type Export,
  type GoalWithStatus,
  type MonthlySnapshotMonths,
  type QuarterlySnapshotQuarters,
  type Snapshot,
  type Task,
  type TaskWithHistory,
  type WeeklySnapshotWeeks,
} from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { addConversation, addQuestion } from "../db/conversations.ts";
import { readEveryTable } from "../db/export.ts";
import { addGoal } from "../db/goals.ts";
import { setMeta } from "../db/meta.ts";
import { addSnapshot, readDailyContent } from "../db/snapshots.ts";
import { addTokenUse } from "../db/tokenUses.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { buildTestApp, openTestDatabase, TEST_NOW } from "../testApp.ts";
import { seed } from "./seed.ts";

const TODAY = dayOf(TEST_NOW);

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
    expect(saved.settings).toEqual([{ name: "show-carry-over-count", value: "on" }]);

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

    runCatchUp(db, now);
    expect(readEveryTable(db)).toEqual(seeded);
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
