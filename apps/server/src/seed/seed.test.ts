import {
  type DeliverableWithState,
  dayOf,
  type Export,
  type GoalWithStatus,
  type Task,
} from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { readEveryTable } from "../db/export.ts";
import { addGoal } from "../db/goals.ts";
import { setMeta } from "../db/meta.ts";
import { addSnapshot, readDailyContent } from "../db/snapshots.ts";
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

    const today = await get<Task[]>(`/api/tasks?day=${TODAY}`);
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
      snapshots: 0,
    });
    expect(saved.snapshots).toEqual([]);
    await app.close();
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
    seed(twice, TEST_NOW);

    expect(readEveryTable(twice)).toEqual(expected);
  });
});
