import {
  type DeliverableWithState,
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
import { listDeliverables } from "../db/deliverables.ts";
import { addGoal, findGoal, listGoals } from "../db/goals.ts";
import type { Db } from "../db/open.ts";
import { withState } from "../domain/deliverables.ts";
import { NotFoundError } from "../domain/errors.ts";
import { goalPace, goalProgress, goalStatus } from "../domain/goals.ts";

export type GoalRouteOptions = {
  db: Db;
  now: () => Date;
};

function withStatus(
  goal: Goal,
  deliverables: readonly DeliverableWithState[],
  now: Date,
): GoalWithStatus {
  return {
    ...goal,
    status: goalStatus(goal, now),
    progress: goalProgress(deliverables),
    pace: goalPace(deliverables),
  };
}

/** One goal as every route that answers with a single goal gives it. */
function goalDetail(db: Db, goal: Goal, now: Date): GoalDetail {
  const deliverables = listDeliverables(db, goal.id).map(({ deliverable, goalTargetDate }) =>
    withState(deliverable, goalTargetDate, now),
  );
  return { ...withStatus(goal, deliverables, now), deliverables };
}

/** Every goal, from one query for the goals and one for all of their deliverables. */
function allGoals(db: Db, now: Date): GoalWithStatus[] {
  const byGoal = new Map<number, DeliverableWithState[]>();
  for (const { deliverable, goalTargetDate } of listDeliverables(db)) {
    const own = byGoal.get(deliverable.goalId) ?? [];
    own.push(withState(deliverable, goalTargetDate, now));
    byGoal.set(deliverable.goalId, own);
  }
  return listGoals(db).map((goal) => withStatus(goal, byGoal.get(goal.id) ?? [], now));
}

/** /api/goals: create a goal, list them and read one, each with its status, progress and pace. */
export const goalRoutes: FastifyPluginAsyncZod<GoalRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewGoalSchema, response: { 201: GoalDetailSchema } } },
    async (request, reply) => {
      const moment = now();
      reply.code(201);
      return goalDetail(db, addGoal(db, request.body), moment);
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

  app.get(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.coerce.number().pipe(IdSchema) }),
        response: { 200: GoalDetailSchema },
      },
    },
    async (request) => {
      const moment = now();
      const goal = findGoal(db, request.params.id);
      if (!goal) {
        throw new NotFoundError("There is no goal with that number.");
      }
      return goalDetail(db, goal, moment);
    },
  );
};
