import {
  type DeliverableDetail,
  DeliverableDetailSchema,
  DeliverableWithStateSchema,
  EditDeliverableSchema,
  IdSchema,
  NewDeliverableSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import {
  createDeliverable,
  deliverableOrRefuse,
  editDeliverable,
  finishDeliverable,
  reopenDeliverable,
  updateGoalAchieved,
} from "../changes/deliverables.ts";
import {
  deleteDeliverable,
  listDeliverableDateChanges,
  listDeliverables,
} from "../db/deliverables.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { listDeliverableTasks } from "../db/tasks.ts";
import { withState } from "../domain/deliverables.ts";
import { withHistory } from "../domain/tasks.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type DeliverableRouteOptions = {
  db: Db;
  now: () => Date;
};

const DeliverableParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

/** What every route that answers with one saved deliverable takes and gives. */
const oneDeliverable = {
  params: DeliverableParams,
  response: { 200: DeliverableDetailSchema },
};

/** One deliverable as every route that answers with a single deliverable gives it. */
function readDeliverable(db: Queryable, id: number, now: Date): DeliverableDetail {
  const { deliverable, goalTargetDate } = deliverableOrRefuse(db, id);
  const dateChanges = listDeliverableDateChanges(db, id);
  const tasks = listDeliverableTasks(db, id).map(({ task, moves }) => withHistory(task, moves));
  return { ...withState(deliverable, goalTargetDate, dateChanges, now), dateChanges, tasks };
}

/**
 * /api/deliverables: create a deliverable, list them, read one, edit it, finish
 * it, reopen it and delete it. A deliverable is always given with its state and
 * with `movedFrom`, the day it was due before its due date last changed, and one
 * that is answered alone also has all of its due date changes and its tasks.
 * Creating, finishing, reopening and deleting one also save whether its goal is
 * achieved, and moving one does so for both goals. Every route but the list first
 * catches up on what is due, outside its own transaction, so that a change can't
 * get into a day that is frozen and the tasks given are carried over.
 */
export const deliverableRoutes: FastifyPluginAsyncZod<DeliverableRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewDeliverableSchema, response: { 201: DeliverableDetailSchema } } },
    async (request, reply) => {
      const moment = now();
      runCatchUp(db, moment);
      reply.code(201);
      return inTransaction(db, (tx) =>
        readDeliverable(tx, createDeliverable(tx, request.body, moment), moment),
      );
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
      return listDeliverables(db, request.query.goalId).map(
        ({ deliverable, goalTargetDate, dateChanges }) =>
          withState(deliverable, goalTargetDate, dateChanges, moment),
      );
    },
  );

  app.get("/:id", { schema: oneDeliverable }, async (request) => {
    const moment = now();
    runCatchUp(db, moment);
    return readDeliverable(db, request.params.id, moment);
  });

  app.patch(
    "/:id",
    { schema: { ...oneDeliverable, body: EditDeliverableSchema } },
    async (request) => {
      const moment = now();
      runCatchUp(db, moment);
      return inTransaction(db, (tx) => {
        editDeliverable(tx, request.params.id, request.body, moment);
        return readDeliverable(tx, request.params.id, moment);
      });
    },
  );

  app.post("/:id/finish", { schema: oneDeliverable }, async (request) => {
    const moment = now();
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      finishDeliverable(tx, request.params.id, moment);
      return readDeliverable(tx, request.params.id, moment);
    });
  });

  app.post("/:id/reopen", { schema: oneDeliverable }, async (request) => {
    const moment = now();
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      reopenDeliverable(tx, request.params.id, moment);
      return readDeliverable(tx, request.params.id, moment);
    });
  });

  app.delete(
    "/:id",
    { schema: { params: DeliverableParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      const moment = now();
      runCatchUp(db, moment);
      inTransaction(db, (tx) => {
        const { deliverable } = deliverableOrRefuse(tx, request.params.id);
        deleteDeliverable(tx, deliverable.id);
        updateGoalAchieved(tx, deliverable.goalId, moment);
      });
      reply.code(204);
    },
  );
};
