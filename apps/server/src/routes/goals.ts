import {
  type DeliverableWithState,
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
import { createGoal, dropGoal, editGoal, goalOrRefuse, restoreGoal } from "../changes/goals.ts";
import { listDeliverables } from "../db/deliverables.ts";
import { deleteGoal, listGoalDateChanges, listGoals } from "../db/goals.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { withState } from "../domain/deliverables.ts";
import { withStatus } from "../domain/goals.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type GoalRouteOptions = {
  db: Db;
  now: () => Date;
};

/** One goal as every route that answers with a single goal gives it. */
function goalDetail(db: Queryable, goal: Goal, now: Date): GoalDetail {
  const deliverables = listDeliverables(db, goal.id).map(
    ({ deliverable, goalTargetDate, dateChanges }) =>
      withState(deliverable, goalTargetDate, dateChanges, now),
  );
  const dateChanges = listGoalDateChanges(db, goal.id);
  return { ...withStatus(goal, deliverables, now), deliverables, dateChanges };
}

/** Every goal, from one query for the goals and one list of all of their deliverables. */
function allGoals(db: Db, now: Date): GoalWithStatus[] {
  const byGoal = new Map<number, DeliverableWithState[]>();
  for (const { deliverable, goalTargetDate, dateChanges } of listDeliverables(db)) {
    const own = byGoal.get(deliverable.goalId) ?? [];
    own.push(withState(deliverable, goalTargetDate, dateChanges, now));
    byGoal.set(deliverable.goalId, own);
  }
  return listGoals(db).map((goal) => withStatus(goal, byGoal.get(goal.id) ?? [], now));
}

const GoalParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

/** What every route that answers with one saved goal takes and gives. */
const oneGoal = { params: GoalParams, response: { 200: GoalDetailSchema } };

/** One goal as the API gives it. Every route that answers with a saved goal answers with this. */
function readGoal(db: Queryable, id: number, now: Date): GoalDetail {
  return goalDetail(db, goalOrRefuse(db, id), now);
}

/**
 * /api/goals: create a goal, list them, read one, edit it, drop it, restore it
 * and delete it. A goal is always given with its status, progress and pace, and
 * one that is answered alone also has its deliverables and target date changes.
 *
 * Every route that changes a goal first catches up on what is due, outside its own
 * transaction, so that the change can't get into a day that is frozen.
 */
export const goalRoutes: FastifyPluginAsyncZod<GoalRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewGoalSchema, response: { 201: GoalDetailSchema } } },
    async (request, reply) => {
      const moment = now();
      runCatchUp(db, moment);
      reply.code(201);
      return inTransaction(db, (tx) => readGoal(tx, createGoal(tx, request.body), moment));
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
      const all = allGoals(db, moment);
      return status === undefined ? all : all.filter((goal) => goal.status === status);
    },
  );

  app.get("/:id", { schema: oneGoal }, async (request) => readGoal(db, request.params.id, now()));

  app.patch("/:id", { schema: { ...oneGoal, body: EditGoalSchema } }, async (request) => {
    const moment = now();
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      editGoal(tx, request.params.id, request.body, moment);
      return readGoal(tx, request.params.id, moment);
    });
  });

  app.post("/:id/drop", { schema: oneGoal }, async (request) => {
    const moment = now();
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      dropGoal(tx, request.params.id, moment);
      return readGoal(tx, request.params.id, moment);
    });
  });

  app.post("/:id/restore", { schema: oneGoal }, async (request) => {
    const moment = now();
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      restoreGoal(tx, request.params.id);
      return readGoal(tx, request.params.id, moment);
    });
  });

  app.delete(
    "/:id",
    { schema: { params: GoalParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      runCatchUp(db, now());
      inTransaction(db, (tx) => deleteGoal(tx, goalOrRefuse(tx, request.params.id).id));
      reply.code(204);
    },
  );
};
