import {
  CheckOffTaskSchema,
  type Day,
  DaySchema,
  EditTaskSchema,
  IdSchema,
  NewTaskSchema,
  ReorderTasksSchema,
  type TaskWithHistory,
  TaskWithHistorySchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { completeTask, reopenTask } from "../changes/checkOffTask.ts";
import { createTask } from "../changes/createTask.ts";
import { deleteTask } from "../changes/deleteTask.ts";
import { editTask } from "../changes/editTask.ts";
import { taskOrRefuse } from "../changes/findTask.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import { listDeliverableTasks, listTasks, saveTaskPosition } from "../db/tasks.ts";
import { refuseChangedDay, refuseFrozenDay, withHistory } from "../domain/tasks.ts";
import { runCatchUp } from "../jobs/catchUp.ts";

export type TaskRouteOptions = {
  db: Db;
  now: () => Date;
};

const TaskParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

/** What completing a task and reopening it take and give. */
const checkOff = {
  params: TaskParams,
  body: CheckOffTaskSchema,
  response: { 200: TaskWithHistorySchema },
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

/** One task as every route that answers with a single task gives it. */
function readTask(db: Queryable, id: number): TaskWithHistory {
  const { task, moves } = taskOrRefuse(db, id);
  return withHistory(task, moves);
}

/** The tasks of one day, or the unplanned ones for `null`, as every route that answers with a list gives them. */
function readTasks(db: Queryable, day: Day | null): TaskWithHistory[] {
  return listTasks(db, day).map(({ task, moves }) => withHistory(task, moves));
}

/**
 * /api/tasks: create a task, list those of one day, those of one deliverable or
 * the unplanned ones, put a day's tasks in order, edit a task, which also moves
 * it to another day or to unplanned, complete it, reopen it and delete it. A task
 * is always given with how many times it was carried over and the day it was last
 * moved from by hand.
 *
 * Completing and reopening take the day whose list was used. Completed on
 * yesterday's list, which is open until noon, a task goes back to yesterday and
 * counts for it. Nothing done on a frozen day is reopened.
 *
 * Every route first catches up on what is due, outside its own transaction, so
 * that it stays saved when the route then refuses. One that can leave a task
 * unfinished on a past day carries it over after its write.
 */
export const taskRoutes: FastifyPluginAsyncZod<TaskRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.post(
    "/",
    { schema: { body: NewTaskSchema, response: { 201: TaskWithHistorySchema } } },
    async (request, reply) => {
      const moment = now();
      runCatchUp(db, moment);
      reply.code(201);
      return inTransaction(db, (tx) => readTask(tx, createTask(tx, request.body, moment)));
    },
  );

  app.get(
    "/",
    { schema: { querystring: TaskListQuery, response: { 200: z.array(TaskWithHistorySchema) } } },
    async (request) => {
      const { day, deliverableId } = request.query;
      runCatchUp(db, now());
      if (deliverableId === undefined) {
        return readTasks(db, day ?? null);
      }
      const found = listDeliverableTasks(db, deliverableId);
      return found.map(({ task, moves }) => withHistory(task, moves));
    },
  );

  app.post(
    "/reorder",
    { schema: { body: ReorderTasksSchema, response: { 200: z.array(TaskWithHistorySchema) } } },
    async (request) => {
      const { day, taskIds } = request.body;
      const moment = now();
      runCatchUp(db, moment);
      return inTransaction(db, (tx) => {
        refuseFrozenDay(day, moment);
        const saved = listTasks(tx, day).map(({ task }) => task);
        refuseChangedDay(saved, taskIds);
        for (const [position, id] of taskIds.entries()) {
          saveTaskPosition(tx, id, position);
        }
        return readTasks(tx, day);
      });
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        params: TaskParams,
        body: EditTaskSchema,
        response: { 200: TaskWithHistorySchema },
      },
    },
    async (request) => {
      const moment = now();
      const { id } = request.params;
      runCatchUp(db, moment);
      return inTransaction(db, (tx) => {
        editTask(tx, id, request.body, moment);
        return readTask(tx, id);
      });
    },
  );

  app.post("/:id/complete", { schema: checkOff }, async (request) => {
    const moment = now();
    const { id } = request.params;
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      completeTask(tx, id, request.body?.day ?? null, moment);
      return readTask(tx, id);
    });
  });

  app.post("/:id/reopen", { schema: checkOff }, async (request) => {
    const moment = now();
    const { id } = request.params;
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      reopenTask(tx, id, request.body?.day ?? null, moment);
      return readTask(tx, id);
    });
  });

  app.delete(
    "/:id",
    { schema: { params: TaskParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      runCatchUp(db, now());
      inTransaction(db, (tx) => deleteTask(tx, request.params.id));
      reply.code(204);
    },
  );
};
