import { DailySnapshotSchema, DaySchema, freezesAt } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { listDeliverablesFinishedOn, listDeliverableTitles } from "../db/deliverables.ts";
import type { Db } from "../db/open.ts";
import { listTasksLinkedTo } from "../db/tasks.ts";
import { dailyContent, refuseDayWithoutSnapshot } from "../domain/snapshots.ts";
import { runCarryOver } from "../jobs/carryOver.ts";

export type SnapshotRouteOptions = {
  db: Db;
  now: () => Date;
};

const DayParams = z.object({ day: DaySchema });

/**
 * /api/snapshots: read how a period stood. The kind is part of the path.
 *
 * GET /daily/:day gives today so far, and yesterday until it freezes at noon,
 * both worked out from live data.
 */
export const snapshotRoutes: FastifyPluginAsyncZod<SnapshotRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.get(
    "/daily/:day",
    { schema: { params: DayParams, response: { 200: DailySnapshotSchema } } },
    async (request) => {
      const { day } = request.params;
      const moment = now();
      runCarryOver(db, moment);
      refuseDayWithoutSnapshot(day, moment);
      const found = listTasksLinkedTo(db, day);
      const deliverableIds = found.flatMap(({ task }) => task.deliverableId ?? []);
      const deliverables = listDeliverableTitles(db, deliverableIds);
      const finished = listDeliverablesFinishedOn(db, day);
      return {
        kind: "daily" as const,
        periodStart: day,
        isFrozen: false,
        freezesAt: freezesAt(day).toISOString(),
        content: dailyContent(day, found, deliverables, finished),
      };
    },
  );
};
