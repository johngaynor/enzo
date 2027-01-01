import { DeliverableWithStateSchema, IdSchema, NewDeliverableSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { addDeliverable, findDeliverable, listDeliverables } from "../db/deliverables.ts";
import { findGoal } from "../db/goals.ts";
import type { Db } from "../db/open.ts";
import { withState } from "../domain/deliverables.ts";
import { NotFoundError } from "../domain/errors.ts";

export type DeliverableRouteOptions = {
  db: Db;
  now: () => Date;
};

/** /api/deliverables: create a deliverable, list them and read one, each with its state. */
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
      const goal = findGoal(db, request.body.goalId);
      if (!goal) {
        throw new NotFoundError("There is no goal with that number.");
      }
      reply.code(201);
      return withState(addDeliverable(db, request.body), goal.targetDate, moment);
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

  app.get(
    "/:id",
    {
      schema: {
        params: z.object({ id: z.coerce.number().pipe(IdSchema) }),
        response: { 200: DeliverableWithStateSchema },
      },
    },
    async (request) => {
      const moment = now();
      const found = findDeliverable(db, request.params.id);
      if (!found) {
        throw new NotFoundError("There is no deliverable with that number.");
      }
      return withState(found.deliverable, found.goalTargetDate, moment);
    },
  );
};
