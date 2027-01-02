import {
  DailySnapshotDaysSchema,
  DailySnapshotSchema,
  DaySchema,
  freezesAt,
  isDayOpen,
  MonthlySnapshotMonthsSchema,
  MonthlySnapshotSchema,
  periodFreezesAt,
  periodOf,
  QuarterlySnapshotQuartersSchema,
  QuarterlySnapshotSchema,
  WeeklySnapshotSchema,
  WeeklySnapshotWeeksSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import type { Db } from "../db/open.ts";
import {
  findDailySnapshot,
  findPeriodSnapshot,
  listSnapshotStarts,
  readDailyContent,
  readMonthlyContent,
  readQuarterlyContent,
  readWeeklyContent,
} from "../db/snapshots.ts";
import {
  findMonthlyWork,
  findWeeklyWork,
  readMonthlyWork,
  readWeeklyWork,
} from "../db/workSnapshots.ts";
import {
  isPeriodFrozen,
  monthAsOf,
  noSuchMonthlySnapshot,
  noSuchQuarterlySnapshot,
  noSuchSnapshot,
  noSuchWeeklySnapshot,
  quarterAsOf,
  refuseDayToCome,
  weekAsOf,
} from "../domain/snapshots.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type SnapshotRouteOptions = {
  db: Db;
  now: () => Date;
};

const DayParams = z.object({ day: DaySchema });

/**
 * /api/snapshots: read how a period stood. The kind is part of the path.
 *
 * GET /daily lists the days that are frozen and have a snapshot, newest first. A
 * day that is open is left out even if it was saved, since the clock decides.
 *
 * GET /daily/:day gives today so far, and yesterday until it freezes at noon,
 * both worked out from live data. From then on it gives the day as it was saved,
 * whatever was changed or deleted since. A day before the first one saved has none.
 *
 * GET /weekly lists the Monday of each week that is frozen and has a snapshot, newest
 * first. A week that is open is left out even if it was saved, as a day is.
 *
 * GET /weekly/:day takes any day of a week. It gives this week so far, and last
 * week until it freezes at noon on Monday, from what the daily snapshot of each day
 * shows. A day that is frozen and has none counts 0. Its deliverables have their
 * titles as they are now, and one deleted since is still there. It also gives the
 * deliverables that slipped in the week, from live data, which leaves out a deleted
 * one. From then on it gives the week as it was saved, whatever was changed or
 * deleted since. A week before the first one saved has none. Beside these plans it gives
 * `work`: the hours of each day, the hours target and the stress ratings, with their
 * contributors and no note. That is live and then frozen in the same way, and `null` when
 * the week was saved with none. A week saved before contributors were kept gives none.
 *
 * GET /monthly lists the 1st of each month that is frozen and has a snapshot, newest
 * first. A month that is open is left out even if it was saved, as a day is.
 *
 * GET /monthly/:day takes any day of a month. It gives this month so far, and last
 * month until it freezes at noon on the 1st: the deliverables due in it, the due dates
 * moved in it, and how each goal stands that hadn't ended before it, judged as its last
 * day ended. All are from live data, which leaves out a deleted one. From then on it gives
 * the month as it was saved, whatever was changed or deleted since. A month before the
 * first one saved has none. Beside these plans it gives `work`, as a week does, but with
 * the hours target of each week that has a day in the month.
 *
 * GET /quarterly lists the first day of each quarter that is frozen and has a snapshot,
 * newest first. A quarter that is open is left out even if it was saved, as a day is.
 *
 * GET /quarterly/:day takes any day of a quarter. It gives how each goal stands in this
 * quarter so far, and how each stood as last quarter ended until that freezes at noon on
 * the first day of this one, both worked out from live data. Each goal has its progress as
 * the quarter began and as it ended, or now, out of the deliverables it has now. Goals have
 * their titles as they are now, and a deleted one is left out. From then on it gives the
 * quarter as it was saved, whatever was changed or deleted since. A quarter before the
 * first one saved has none.
 */
export const snapshotRoutes: FastifyPluginAsyncZod<SnapshotRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.get("/daily", { schema: { response: { 200: DailySnapshotDaysSchema } } }, async () => {
    const moment = now();
    runCatchUp(db, moment);
    return { days: listSnapshotStarts(db, "daily").filter((day) => !isDayOpen(day, moment)) };
  });

  app.get(
    "/daily/:day",
    { schema: { params: DayParams, response: { 200: DailySnapshotSchema } } },
    async (request) => {
      const { day } = request.params;
      const moment = now();
      runCatchUp(db, moment);
      refuseDayToCome(day, moment);
      const isFrozen = !isDayOpen(day, moment);
      const content = isFrozen ? findDailySnapshot(db, day) : readDailyContent(db, day);
      if (!content) {
        throw noSuchSnapshot();
      }
      return {
        kind: "daily" as const,
        periodStart: day,
        isFrozen,
        freezesAt: freezesAt(day).toISOString(),
        content,
      };
    },
  );

  app.get("/weekly", { schema: { response: { 200: WeeklySnapshotWeeksSchema } } }, async () => {
    const moment = now();
    runCatchUp(db, moment);
    const mondays = listSnapshotStarts(db, "weekly");
    return {
      weeks: mondays.filter((monday) => isPeriodFrozen(periodOf("weekly", monday), moment)),
    };
  });

  app.get(
    "/weekly/:day",
    { schema: { params: DayParams, response: { 200: WeeklySnapshotSchema } } },
    async (request) => {
      const moment = now();
      runCatchUp(db, moment);
      const { week, isFrozen } = weekAsOf(request.params.day, moment);
      const content = isFrozen
        ? findPeriodSnapshot(db, "weekly", week.firstDay)
        : readWeeklyContent(db, week, moment);
      if (!content) {
        throw noSuchWeeklySnapshot();
      }
      const work = isFrozen
        ? (findWeeklyWork(db, week.firstDay) ?? null)
        : readWeeklyWork(db, week, moment);
      return {
        kind: "weekly" as const,
        periodStart: week.firstDay,
        isFrozen,
        freezesAt: periodFreezesAt(week).toISOString(),
        content,
        work,
      };
    },
  );

  app.get("/monthly", { schema: { response: { 200: MonthlySnapshotMonthsSchema } } }, async () => {
    const moment = now();
    runCatchUp(db, moment);
    const firsts = listSnapshotStarts(db, "monthly");
    return {
      months: firsts.filter((first) => isPeriodFrozen(periodOf("monthly", first), moment)),
    };
  });

  app.get(
    "/monthly/:day",
    { schema: { params: DayParams, response: { 200: MonthlySnapshotSchema } } },
    async (request) => {
      const moment = now();
      runCatchUp(db, moment);
      const { month, isFrozen } = monthAsOf(request.params.day, moment);
      const content = isFrozen
        ? findPeriodSnapshot(db, "monthly", month.firstDay)
        : readMonthlyContent(db, month, moment);
      if (!content) {
        throw noSuchMonthlySnapshot();
      }
      const work = isFrozen
        ? (findMonthlyWork(db, month.firstDay) ?? null)
        : readMonthlyWork(db, month, moment);
      return {
        kind: "monthly" as const,
        periodStart: month.firstDay,
        isFrozen,
        freezesAt: periodFreezesAt(month).toISOString(),
        content,
        work,
      };
    },
  );

  app.get(
    "/quarterly",
    { schema: { response: { 200: QuarterlySnapshotQuartersSchema } } },
    async () => {
      const moment = now();
      runCatchUp(db, moment);
      const firsts = listSnapshotStarts(db, "quarterly");
      return {
        quarters: firsts.filter((first) => isPeriodFrozen(periodOf("quarterly", first), moment)),
      };
    },
  );

  app.get(
    "/quarterly/:day",
    { schema: { params: DayParams, response: { 200: QuarterlySnapshotSchema } } },
    async (request) => {
      const moment = now();
      runCatchUp(db, moment);
      const { quarter, isFrozen } = quarterAsOf(request.params.day, moment);
      const content = isFrozen
        ? findPeriodSnapshot(db, "quarterly", quarter.firstDay)
        : readQuarterlyContent(db, quarter, moment);
      if (!content) {
        throw noSuchQuarterlySnapshot();
      }
      return {
        kind: "quarterly" as const,
        periodStart: quarter.firstDay,
        isFrozen,
        freezesAt: periodFreezesAt(quarter).toISOString(),
        content,
      };
    },
  );
};
