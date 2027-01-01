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
import { addGoal, deleteGoal, findGoal, listGoals, saveGoalDroppedAt } from "../db/goals.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { NotFoundError } from "../domain/errors.ts";
import { goalStatus, momentDropped } from "../domain/goals.ts";

export type GoalRouteOptions = {
  db: Db;
  now: () => Date;
};

function withStatus(goal: Goal, now: Date): GoalWithStatus {
  return { ...goal, status: goalStatus(goal, now) };
}

const GoalParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

/** What every route that answers with one saved goal takes and gives. */
const oneGoal = { params: GoalParams, response: { 200: GoalWithStatusSchema } };

function noSuchGoal(): NotFoundError {
  return new NotFoundError("There is no goal with that number.");
}

function goalOrRefuse(db: Queryable, id: number): Goal {
  const goal = findGoal(db, id);
  if (!goal) {
    throw noSuchGoal();
  }
  return goal;
}

/** One goal as the API gives it. Every route that answers with a saved goal answers with this. */
function readGoal(db: Queryable, id: number, now: Date): GoalWithStatus {
  return withStatus(goalOrRefuse(db, id), now);
}

/**
 * /api/goals: create a goal, list them, read one, drop it, restore it and
 * delete it. A goal is always given with its status.
 */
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

  app.get("/:id", { schema: oneGoal }, async (request) => readGoal(db, request.params.id, now()));

  app.post("/:id/drop", { schema: oneGoal }, async (request) => {
    const moment = now();
    return inTransaction(db, (tx) => {
      const goal = goalOrRefuse(tx, request.params.id);
      saveGoalDroppedAt(tx, goal.id, momentDropped(goal, moment));
      return readGoal(tx, goal.id, moment);
    });
  });

  app.post("/:id/restore", { schema: oneGoal }, async (request) => {
    const moment = now();
    return inTransaction(db, (tx) => {
      const goal = goalOrRefuse(tx, request.params.id);
      saveGoalDroppedAt(tx, goal.id, null);
      return readGoal(tx, goal.id, moment);
    });
  });

  app.delete(
    "/:id",
    { schema: { params: GoalParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      if (!deleteGoal(db, request.params.id)) {
        throw noSuchGoal();
      }
      reply.code(204);
    },
  );
};
