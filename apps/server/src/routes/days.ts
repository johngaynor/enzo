import { DayListSchema, DaySchema, isDayOpen } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import type { Db } from "../db/open.ts";
import { listTasksSeenOn } from "../db/tasks.ts";
import { asDaySees } from "../domain/tasks.ts";
import { runCarryOver } from "../jobs/carryOver.ts";

export type DayRouteOptions = {
  db: Db;
  now: () => Date;
};

const DayParams = z.object({ day: DaySchema });

/**
 * GET /api/days/:day: one day's list as that day sees it, and whether the day is
 * still open. It has the tasks that were carried over from the day too, which
 * GET /api/tasks gives only for the day they are on now.
 */
export const dayRoutes: FastifyPluginAsyncZod<DayRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.get(
    "/:day",
    { schema: { params: DayParams, response: { 200: DayListSchema } } },
    async (request) => {
      const { day } = request.params;
      const moment = now();
      runCarryOver(db, moment);
      const found = listTasksSeenOn(db, day);
      return {
        day,
        isOpen: isDayOpen(day, moment),
        tasks: found.map(({ task, moves }) => asDaySees(task, moves, day, moment)),
      };
    },
  );
};
