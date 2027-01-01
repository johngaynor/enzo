import { DailySnapshotSchema, DaySchema, freezesAt, isDayOpen } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import type { Db } from "../db/open.ts";
import { findDailySnapshot, readDailyContent } from "../db/snapshots.ts";
import { noSuchSnapshot, refuseDayToCome } from "../domain/snapshots.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type SnapshotRouteOptions = {
  db: Db;
  now: () => Date;
};

const DayParams = z.object({ day: DaySchema });

/**
 * /api/snapshots: read how a period stood. The kind is part of the path.
 *
 * GET /daily/:day gives today so far, and yesterday until it freezes at noon,
 * both worked out from live data. From then on it gives the day as it was saved,
 * whatever was changed or deleted since. A day before the first one saved has none.
 */
export const snapshotRoutes: FastifyPluginAsyncZod<SnapshotRouteOptions> = async (app, options) => {
  const { db, now } = options;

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
};
