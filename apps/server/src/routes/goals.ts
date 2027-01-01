import {
  type Goal,
  GoalStatusSchema,
  type GoalWithStatus,
  GoalWithStatusSchema,
  IdSchema,
  NewGoalSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { addGoal, findGoal, listGoals } from "../db/goals.ts";
import type { Db } from "../db/open.ts";
import { NotFoundError } from "../domain/errors.ts";
import { goalStatus } from "../domain/goals.ts";

export type GoalRouteOptions = {
  db: Db;
  now: () => Date;
};

function withStatus(goal: Goal, now: Date): GoalWithStatus {
  return { ...goal, status: goalStatus(goal, now) };
}

/** /api/goals: create a goal, list them and read one, each with its status. */
export const goalRoutes: FastifyPluginAsyncZod<GoalRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewGoalSchema, response: { 201: GoalWithStatusSchema } } },
    async (request, reply) => {
      const moment = now();
      reply.code(201);
      return withStatus(addGoal(db, request.body), moment);
    },
  );

  app.get(
    "/",
    {
      schema: {
        querystring: z.object({ status: GoalStatusSchema.optional() }),
        response: { 200: z.array(GoalWithStatusSchema) },
      },
    },
    async (request) => {
      const moment = now();
      const { status } = request.query;
      const all = listGoals(db).map((goal) => withStatus(goal, moment));
      return status === undefined ? all : all.filter((goal) => goal.status === status);
    },
  );

  app.get(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.coerce.number().pipe(IdSchema) }),
        response: { 200: GoalWithStatusSchema },
      },
    },
    async (request) => {
      const moment = now();
      const goal = findGoal(db, request.params.id);
      if (!goal) {
        throw new NotFoundError("There is no goal with that number.");
      }
      return withStatus(goal, moment);
    },
  );
};
