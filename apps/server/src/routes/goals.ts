import {
  EditGoalSchema,
  type Goal,
  type GoalDetail,
  GoalDetailSchema,
  GoalStatusSchema,
  type GoalWithStatus,
  GoalWithStatusSchema,
  IdSchema,
  NewGoalSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import {
  addGoal,
  addGoalDateChange,
  findGoal,
  listGoalDateChanges,
  listGoals,
  updateGoal,
} from "../db/goals.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { NotFoundError } from "../domain/errors.ts";
import { goalStatus, targetDateChange } from "../domain/goals.ts";

export type GoalRouteOptions = {
  db: Db;
  now: () => Date;
};

const ParamsSchema = z.object({ id: z.coerce.number().pipe(IdSchema) });

function withStatus(goal: Goal, now: Date): GoalWithStatus {
  return { ...goal, status: goalStatus(goal, now) };
}

/** A goal as every route that answers with one goal gives it. */
function withDetail(db: Queryable, goal: Goal, now: Date): GoalDetail {
  return { ...withStatus(goal, now), dateChanges: listGoalDateChanges(db, goal.id) };
}

function getGoal(db: Queryable, id: number): Goal {
  const goal = findGoal(db, id);
  if (!goal) {
    throw new NotFoundError("There is no goal with that number.");
  }
  return goal;
}

/**
 * /api/goals: create a goal, list them, read one and edit one, each with its
 * status. A goal that is answered alone also has its target date changes.
 */
export const goalRoutes: FastifyPluginAsyncZod<GoalRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewGoalSchema, response: { 201: GoalDetailSchema } } },
    async (request, reply) => {
      const moment = now();
      reply.code(201);
      return withDetail(db, addGoal(db, request.body), moment);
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
    { schema: { params: ParamsSchema, response: { 200: GoalDetailSchema } } },
    async (request) => {
      const moment = now();
      return withDetail(db, getGoal(db, request.params.id), moment);
    },
  );

  app.patch(
    "/:id",
    {
      schema: { params: ParamsSchema, body: EditGoalSchema, response: { 200: GoalDetailSchema } },
    },
    async (request) => {
      const moment = now();
      const { id } = request.params;
      return inTransaction(db, (tx) => {
        const change = targetDateChange(getGoal(tx, id), request.body, moment);
        updateGoal(tx, id, request.body);
        if (change) {
          addGoalDateChange(tx, id, change);
        }
        return withDetail(tx, getGoal(tx, id), moment);
      });
    },
  );
};
