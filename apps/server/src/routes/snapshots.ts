import {
  DailySnapshotDaysSchema,
  DailySnapshotSchema,
  DaySchema,
  freezesAt,
  isDayOpen,
  periodFreezesAt,
  WeeklySnapshotSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import type { Db } from "../db/open.ts";
import {
  findDailySnapshot,
  findWeeklySnapshot,
  listDailySnapshotDays,
  readDailyContent,
  readWeeklyContent,
} from "../db/snapshots.ts";
import {
  noSuchSnapshot,
  noSuchWeeklySnapshot,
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
 * GET /weekly/:day takes any day of a week. It gives this week so far, and last
 * week until it freezes at noon on Monday, from what the daily snapshot of each day
 * shows. A day that is frozen and has none counts 0. Its deliverables have their
 * titles as they are now, and one deleted since is still there. It also gives the
 * deliverables that slipped in the week, from live data, which leaves out a deleted
 * one. From then on it gives the week as it was saved, whatever was changed or
 * deleted since. A week before the first one saved has none.
 */
export const snapshotRoutes: FastifyPluginAsyncZod<SnapshotRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.get("/daily", { schema: { response: { 200: DailySnapshotDaysSchema } } }, async () => {
    const moment = now();
    runCatchUp(db, moment);
    return { days: listDailySnapshotDays(db).filter((day) => !isDayOpen(day, moment)) };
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

  app.get(
    "/weekly/:day",
    { schema: { params: DayParams, response: { 200: WeeklySnapshotSchema } } },
    async (request) => {
      const moment = now();
      runCatchUp(db, moment);
      const { week, isFrozen } = weekAsOf(request.params.day, moment);
      const content = isFrozen
        ? findWeeklySnapshot(db, week.firstDay)
        : readWeeklyContent(db, week, moment);
      if (!content) {
        throw noSuchWeeklySnapshot();
      }
      return {
        kind: "weekly" as const,
        periodStart: week.firstDay,
        isFrozen,
        freezesAt: periodFreezesAt(week).toISOString(),
        content,
      };
    },
  );
};
