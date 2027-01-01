import {
  type DeliverableWithState,
  DeliverableWithStateSchema,
  type Goal,
  IdSchema,
  NewDeliverableSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import {
  addDeliverable,
  type DeliverableAndTarget,
  deleteDeliverable,
  findDeliverable,
  listDeliverables,
  saveDeliverableFinishedOn,
} from "../db/deliverables.ts";
import { findGoal, saveGoalAchievedOn } from "../db/goals.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { dayFinished, withState } from "../domain/deliverables.ts";
import { NotFoundError } from "../domain/errors.ts";
import { dayAchieved } from "../domain/goals.ts";

export type DeliverableRouteOptions = {
  db: Db;
  now: () => Date;
};

const DeliverableParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

/** What every route that answers with one saved deliverable takes and gives. */
const oneDeliverable = {
  params: DeliverableParams,
  response: { 200: DeliverableWithStateSchema },
};

function goalOrRefuse(db: Queryable, id: number): Goal {
  const goal = findGoal(db, id);
  if (!goal) {
    throw new NotFoundError("There is no goal with that number.");
  }
  return goal;
}

function deliverableOrRefuse(db: Queryable, id: number): DeliverableAndTarget {
  const found = findDeliverable(db, id);
  if (!found) {
    throw new NotFoundError("There is no deliverable with that number.");
  }
  return found;
}

/** One deliverable as the API gives it. */
function readDeliverable(db: Queryable, id: number, now: Date): DeliverableWithState {
  const { deliverable, goalTargetDate } = deliverableOrRefuse(db, id);
  return withState(deliverable, goalTargetDate, now);
}

/** Brings a goal's achieved day in line with its deliverables, after a change to them. */
function updateGoalAchieved(tx: Queryable, goalId: number, now: Date): void {
  const goal = goalOrRefuse(tx, goalId);
  const deliverables = listDeliverables(tx, goalId).map(({ deliverable }) => deliverable);
  saveGoalAchievedOn(tx, goalId, dayAchieved(goal, deliverables, now));
}

/**
 * /api/deliverables: create a deliverable, list them, read one, finish it,
 * reopen it and delete it. A deliverable is always given with its state.
 * Creating, finishing, reopening and deleting one also save whether its goal is
 * achieved.
 */
export const deliverableRoutes: FastifyPluginAsyncZod<DeliverableRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewDeliverableSchema, response: { 201: DeliverableWithStateSchema } } },
    async (request, reply) => {
      const moment = now();
      reply.code(201);
      return inTransaction(db, (tx) => {
        const goal = goalOrRefuse(tx, request.body.goalId);
        const added = addDeliverable(tx, request.body);
        updateGoalAchieved(tx, goal.id, moment);
        return withState(added, goal.targetDate, moment);
      });
    },
  );

  app.get(
    "/",
    {
      schema: {
        querystring: z.object({ goalId: z.coerce.number().pipe(IdSchema).optional() }),
        response: { 200: z.array(DeliverableWithStateSchema) },
      },
    },
    async (request) => {
      const moment = now();
      return listDeliverables(db, request.query.goalId).map(({ deliverable, goalTargetDate }) =>
        withState(deliverable, goalTargetDate, moment),
      );
    },
  );

  app.get("/:id", { schema: oneDeliverable }, async (request) =>
    readDeliverable(db, request.params.id, now()),
  );

  app.post("/:id/finish", { schema: oneDeliverable }, async (request) => {
    const moment = now();
    return inTransaction(db, (tx) => {
      const { deliverable } = deliverableOrRefuse(tx, request.params.id);
      saveDeliverableFinishedOn(tx, deliverable.id, dayFinished(deliverable, moment));
      updateGoalAchieved(tx, deliverable.goalId, moment);
      return readDeliverable(tx, deliverable.id, moment);
    });
  });

  app.post("/:id/reopen", { schema: oneDeliverable }, async (request) => {
    const moment = now();
    return inTransaction(db, (tx) => {
      const { deliverable } = deliverableOrRefuse(tx, request.params.id);
      saveDeliverableFinishedOn(tx, deliverable.id, null);
      updateGoalAchieved(tx, deliverable.goalId, moment);
      return readDeliverable(tx, deliverable.id, moment);
    });
  });

  app.delete(
    "/:id",
    { schema: { params: DeliverableParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      const moment = now();
      inTransaction(db, (tx) => {
        const { deliverable } = deliverableOrRefuse(tx, request.params.id);
        deleteDeliverable(tx, deliverable.id);
        updateGoalAchieved(tx, deliverable.goalId, moment);
      });
      reply.code(204);
    },
  );
};
