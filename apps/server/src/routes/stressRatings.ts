import { DaySchema, NewStressRatingSchema, StressRatingSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { type Db, inTransaction } from "../db/open.ts";
import { addStressRating, listStressRatings } from "../db/stressRatings.ts";
import { dayBounds } from "../domain/days.ts";

export type StressRatingRouteOptions = {
  db: Db;
  now: () => Date;
};

/**
 * /api/stress-ratings: save a rating, which is always made now, and list those
 * of one day, newest first. No snapshot holds ratings, so nothing catches up first.
 */
export const stressRatingRoutes: FastifyPluginAsyncZod<StressRatingRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewStressRatingSchema, response: { 201: StressRatingSchema } } },
    async (request, reply) => {
      const ratedAt = now().toISOString();
      reply.code(201);
      // One row, and still a transaction: an insert that gives back its row hides
      // a commit that fails, such as on a full disk. A commit of its own throws.
      return inTransaction(db, (tx) => addStressRating(tx, request.body, ratedAt));
    },
  );

  app.get(
    "/",
    {
      schema: {
        querystring: z.object({ day: DaySchema }),
        response: { 200: z.array(StressRatingSchema) },
      },
    },
    async (request) => {
      const { from, until } = dayBounds(request.query.day);
      return listStressRatings(db, from.toISOString(), until.toISOString());
    },
  );
};
