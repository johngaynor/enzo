import {
  countContributors,
  DaySchema,
  EditStressRatingSchema,
  IdSchema,
  NewStressRatingSchema,
  periodOf,
  type StressRating,
  type StressRatingWithContributors,
  StressRatingWithContributorsSchema,
  StressWeekSchema,
  stressRange,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { listStressContributors } from "../db/stressContributors.ts";
import {
  addStressRating,
  deleteStressRating,
  findStressRating,
  listContributorsOf,
  listStressRatings,
  updateStressRating,
} from "../db/stressRatings.ts";
import { dayBounds } from "../domain/days.ts";
import { NotFoundError } from "../domain/errors.ts";
import { refuseUnfitContributors, withContributors } from "../domain/stressRatings.ts";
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

/** Saved ratings as the API gives them. */
function readRatings(db: Queryable, ratings: StressRating[]): StressRatingWithContributors[] {
  return withContributors(ratings, listContributorsOf(db, ratings));
}

function ratingOrRefuse(db: Queryable, id: number): StressRatingWithContributors {
  const found = findStressRating(db, id);
  const [rating] = found ? readRatings(db, [found]) : [];
  if (!rating) {
    throw noSuchRating();
  }
  return rating;
}

/**
 * /api/stress-ratings: save a rating, which is always made now, list those of
 * one day, newest first, edit the level, the note or the contributors of one, and
 * delete one. A rating can be edited and deleted on a frozen day too. Every route
 * that changes one first catches up on what is due, outside its own transaction, so
 * that a change can't get into the snapshot of a week or a month that is frozen,
 * which holds the levels, times and contributors of its ratings.
 *
 * A rating is always given with what added to the stress and what relieved it.
 *
 * GET /week/:day takes any day of a week, also one to come. It gives the week's
 * Monday and Sunday, how many ratings were made in it, the lowest and the highest
 * level, which are `null` when there are none, and how many ratings named each
 * contributor on each side.
 */
export const stressRatingRoutes: FastifyPluginAsyncZod<StressRatingRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post(
    "/",
    {
      schema: {
        body: NewStressRatingSchema,
        response: { 201: StressRatingWithContributorsSchema },
      },
    },
    async (request, reply) => {
      const moment = now();
      const ratedAt = moment.toISOString();
      runCatchUp(db, moment);
      reply.code(201);
      return inTransaction(db, (tx) => {
        refuseUnfitContributors(request.body, listStressContributors(tx));
        const { id } = addStressRating(tx, request.body, ratedAt);
        return ratingOrRefuse(tx, id);
      });
    },
  );

  app.get(
    "/",
    {
      schema: {
        querystring: z.object({ day: DaySchema }),
        response: { 200: z.array(StressRatingWithContributorsSchema) },
      },
    },
    async (request) => {
      const { from, until } = dayBounds(request.query.day);
      return readRatings(db, listStressRatings(db, from.toISOString(), until.toISOString()));
    },
  );

  app.get(
    "/week/:day",
    { schema: { params: WeekParams, response: { 200: StressWeekSchema } } },
    async (request) => {
      const { firstDay, lastDay } = periodOf("weekly", request.params.day);
      const { from } = dayBounds(firstDay);
      const { until } = dayBounds(lastDay);
      const saved = listStressRatings(db, from.toISOString(), until.toISOString());
      const ratings = readRatings(db, saved);
      const contributors = countContributors(ratings);
      return { firstDay, lastDay, ...stressRange(ratings), contributors };
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        params: StressRatingParams,
        body: EditStressRatingSchema,
        response: { 200: StressRatingWithContributorsSchema },
      },
    },
    async (request) => {
      runCatchUp(db, now());
      return inTransaction(db, (tx) => {
        const rating = ratingOrRefuse(tx, request.params.id);
        refuseUnfitContributors(request.body, listStressContributors(tx), rating);
        updateStressRating(tx, rating.id, request.body);
        return ratingOrRefuse(tx, rating.id);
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
