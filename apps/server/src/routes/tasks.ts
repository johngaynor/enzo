import {
  DaySchema,
  IdSchema,
  NewTaskSchema,
  type TaskWithHistory,
  TaskWithHistorySchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { findDeliverable } from "../db/deliverables.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { addTask, deleteTask, findTask, listDeliverableTasks, listTasks } from "../db/tasks.ts";
import { NotFoundError } from "../domain/errors.ts";
import { withHistory } from "../domain/tasks.ts";

export type TaskRouteOptions = {
  db: Db;
};

/** Which list is asked for: one day's, one deliverable's, or the unplanned tasks. */
const TaskListQuery = z
  .object({
    day: DaySchema.optional(),
    deliverableId: z.coerce.number().pipe(IdSchema).optional(),
    unplanned: z.literal("true").optional(),
  })
  .refine(
    ({ day, deliverableId, unplanned }) =>
      [day, deliverableId, unplanned].filter((filter) => filter !== undefined).length === 1,
    {
      path: ["day"],
      message: "Ask for one day, for one deliverable or for the unplanned tasks",
    },
  );

const TaskParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

function noSuchTask(): NotFoundError {
  return new NotFoundError("There is no task with that number.");
}

function refuseMissingDeliverable(db: Queryable, id: number): void {
  if (!findDeliverable(db, id)) {
    throw new NotFoundError("There is no deliverable with that number.");
  }
}

/** One task as every route that answers with a single task gives it. */
function readTask(db: Queryable, id: number): TaskWithHistory {
  const found = findTask(db, id);
  if (!found) {
    throw noSuchTask();
  }
  return withHistory(found.task, found.moves);
}

/**
 * /api/tasks: create a task, list those of one day, those of one deliverable or
 * the unplanned ones, and delete one. A task is always given with how many times
 * it was carried over and the day it was last moved from by hand.
 */
export const taskRoutes: FastifyPluginAsyncZod<TaskRouteOptions> = async (app, options) => {
  const { db } = options;

  app.post(
    "/",
    { schema: { body: NewTaskSchema, response: { 201: TaskWithHistorySchema } } },
    async (request, reply) => {
      const { deliverableId } = request.body;
      reply.code(201);
      return inTransaction(db, (tx) => {
        if (deliverableId != null) {
          refuseMissingDeliverable(tx, deliverableId);
        }
        return readTask(tx, addTask(tx, request.body).id);
      });
    },
  );

  app.get(
    "/",
    { schema: { querystring: TaskListQuery, response: { 200: z.array(TaskWithHistorySchema) } } },
    async (request) => {
      const { day, deliverableId } = request.query;
      const found =
        deliverableId === undefined
          ? listTasks(db, day ?? null)
          : listDeliverableTasks(db, deliverableId);
      return found.map(({ task, moves }) => withHistory(task, moves));
    },
  );

  app.delete(
    "/:id",
    { schema: { params: TaskParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      if (!deleteTask(db, request.params.id)) {
        throw noSuchTask();
      }
      reply.code(204);
    },
  );
};
