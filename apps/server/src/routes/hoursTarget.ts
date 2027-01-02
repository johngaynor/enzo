import { HoursTargetSchema, SetHoursTargetSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { listHoursTargets, saveHoursTarget } from "../db/hoursTargets.ts";
import { type Db, inTransaction } from "../db/open.ts";
import { targetAppliesFrom } from "../domain/hoursTargets.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type HoursTargetRouteOptions = {
  db: Db;
  now: () => Date;
};

/**
 * /api/hours-target: list every target that was saved, by the day it applies from,
 * and set how many hours to work each week, or clear it with `null`. A change applies
 * from the Monday of the current week on. A second change in a week replaces the first,
 * and earlier weeks keep the target they had. A change first catches up on what is due,
 * outside its own transaction: on the 1st or later, the Monday can be in the month
 * before, whose snapshot holds the target of each of its weeks, and a change can't get
 * into that once it is frozen.
 *
 * GET /api/work-sessions/week/:day gives the target that applied to a week.
 */
export const hoursTargetRoutes: FastifyPluginAsyncZod<HoursTargetRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.get("/", { schema: { response: { 200: z.array(HoursTargetSchema) } } }, async () =>
    listHoursTargets(db),
  );

  app.put(
    "/",
    { schema: { body: SetHoursTargetSchema, response: { 200: HoursTargetSchema } } },
    async (request) => {
      const { hoursPerWeek } = request.body;
      const moment = now();
      runCatchUp(db, moment);
      const appliesFrom = targetAppliesFrom(moment);
      // One row, and still a transaction: an insert that gives back its row hides
      // a commit that fails, such as on a full disk. A commit of its own throws.
      return inTransaction(db, (tx) => saveHoursTarget(tx, { hoursPerWeek, appliesFrom }));
    },
  );
};
