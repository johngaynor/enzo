import { HoursTargetSchema, SetHoursTargetSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { saveHoursTarget } from "../db/hoursTargets.ts";
import { type Db, inTransaction } from "../db/open.ts";
import { targetAppliesFrom } from "../domain/hoursTargets.ts";

export type HoursTargetRouteOptions = {
  db: Db;
  now: () => Date;
};

/**
 * /api/hours-target: set how many hours to work each week, or clear it with
 * `null`. It applies from the Monday of the current week on. A second change in
 * a week replaces the first, and earlier weeks keep the target they had. No
 * snapshot holds the target, so nothing catches up first.
 *
 * GET /api/work-sessions/week/:day gives the target that applied to a week.
 */
export const hoursTargetRoutes: FastifyPluginAsyncZod<HoursTargetRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.put(
    "/",
    { schema: { body: SetHoursTargetSchema, response: { 200: HoursTargetSchema } } },
    async (request) => {
      const { hoursPerWeek } = request.body;
      const appliesFrom = targetAppliesFrom(now());
      // One row, and still a transaction: an insert that gives back its row hides
      // a commit that fails, such as on a full disk. A commit of its own throws.
      return inTransaction(db, (tx) => saveHoursTarget(tx, { hoursPerWeek, appliesFrom }));
    },
  );
};
