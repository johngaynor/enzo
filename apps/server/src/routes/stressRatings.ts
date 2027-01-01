import {
  DaySchema,
  EditStressRatingSchema,
  IdSchema,
  NewStressRatingSchema,
  periodOf,
  type StressRating,
  StressRatingSchema,
  StressWeekSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import {
  addStressRating,
  deleteStressRating,
  findStressRating,
  listStressRatings,
  updateStressRating,
} from "../db/stressRatings.ts";
import { dayBounds } from "../domain/days.ts";
import { NotFoundError } from "../domain/errors.ts";
import { stressRange } from "../domain/stressRatings.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { WeekParams } from "./weekParams.ts";

export type StressRatingRouteOptions = {
  db: Db;
  now: () => Date;
};

const StressRatingParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

function noSuchRating(): NotFoundError {
  return new NotFoundError("There is no rating with that number.");
}

function ratingOrRefuse(db: Queryable, id: number): StressRating {
  const found = findStressRating(db, id);
  if (!found) {
    throw noSuchRating();
  }
  return found;
}

/**
 * /api/stress-ratings: save a rating, which is always made now, list those of
 * one day, newest first, edit the level or the note of one, and delete one. A
 * rating can be edited and deleted on a frozen day too. Every route that changes
 * one first catches up on what is due, outside its own transaction, so that a
 * change can't get into the snapshot of a week or a month that is frozen, which
 * holds the levels and times of its ratings.
 *
 * GET /week/:day takes any day of a week, also one to come. It gives the week's
 * Monday and Sunday, how many ratings were made in it, and the lowest and the
 * highest level, which are `null` when there are none.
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
      const moment = now();
      const ratedAt = moment.toISOString();
      runCatchUp(db, moment);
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

  app.get(
    "/week/:day",
    { schema: { params: WeekParams, response: { 200: StressWeekSchema } } },
    async (request) => {
      const { firstDay, lastDay } = periodOf("weekly", request.params.day);
      const { from } = dayBounds(firstDay);
      const { until } = dayBounds(lastDay);
      const ratings = listStressRatings(db, from.toISOString(), until.toISOString());
      return { firstDay, lastDay, ...stressRange(ratings) };
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        params: StressRatingParams,
        body: EditStressRatingSchema,
        response: { 200: StressRatingSchema },
      },
    },
    async (request) => {
      runCatchUp(db, now());
      return inTransaction(db, (tx) => {
        const { id } = ratingOrRefuse(tx, request.params.id);
        updateStressRating(tx, id, request.body);
        return ratingOrRefuse(tx, id);
      });
    },
  );

  app.delete(
    "/:id",
    { schema: { params: StressRatingParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      runCatchUp(db, now());
      if (!deleteStressRating(db, request.params.id)) {
        throw noSuchRating();
      }
      reply.code(204);
    },
  );
};
