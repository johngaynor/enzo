import {
  DaySchema,
  EditWorkSessionSchema,
  IdSchema,
  NewWorkSessionSchema,
  periodOf,
  type WorkSession,
  WorkSessionSchema,
  WorkWeekSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { listHoursTargets } from "../db/hoursTargets.ts";
import { type Db, inTransaction, type Queryable } from "../db/open.ts";
import {
  addWorkSession,
  deleteWorkSession,
  findRunningWorkSession,
  findWorkSession,
  listWorkSessions,
  saveWorkSessionEndedAt,
  updateWorkSession,
} from "../db/workSessions.ts";
import { NotFoundError } from "../domain/errors.ts";
import { targetOfWeek } from "../domain/hoursTargets.ts";
import {
  momentEnded,
  refuseInFuture,
  refuseOverlap,
  refuseSecondClockIn,
  refuseSessionEdit,
  runningOrRefuse,
  touchesDay,
  workedInPeriod,
} from "../domain/workSessions.ts";
import { runCatchUp } from "../jobs/catchUp.ts";
import { WeekParams } from "./weekParams.ts";

export type WorkSessionRouteOptions = {
  db: Db;
  now: () => Date;
};

const WorkSessionParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

function sessionOrRefuse(db: Queryable, id: number): WorkSession {
  const found = findWorkSession(db, id);
  if (!found) {
    throw new NotFoundError("There is no work session with that number.");
  }
  return found;
}

/**
 * /api/work-sessions: clock in, which starts a session, clock out, which ends
 * the running one, add a finished session by hand, list the sessions that touch a
 * day, each with its real start and end, edit the start or the end of one, and
 * delete one, both finished or running. A session can be added, edited or deleted
 * also on a day that is frozen. Every route that changes one first catches up on
 * what is due, outside its own transaction, so that a change can't get into the
 * snapshot of a week or a month that is frozen, which holds the hours.
 *
 * GET /week/:day takes any day of a week, also one to come. It gives the week's
 * Monday and Sunday, the time worked on each of its days, the total, and the
 * hours target that applied to it, which is `null` when there was none. A running
 * session counts up to now.
 */
export const workSessionRoutes: FastifyPluginAsyncZod<WorkSessionRouteOptions> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post(
    "/clock-in",
    { schema: { response: { 201: WorkSessionSchema } } },
    async (_request, reply) => {
      const moment = now();
      runCatchUp(db, moment);
      reply.code(201);
      return inTransaction(db, (tx) => {
        refuseSecondClockIn(findRunningWorkSession(tx));
        return addWorkSession(tx, { startedAt: moment.toISOString(), endedAt: null });
      });
    },
  );

  app.post(
    "/",
    { schema: { body: NewWorkSessionSchema, response: { 201: WorkSessionSchema } } },
    async (request, reply) => {
      const moment = now();
      runCatchUp(db, moment);
      refuseInFuture(request.body, moment);
      reply.code(201);
      return inTransaction(db, (tx) => {
        refuseOverlap(request.body, listWorkSessions(tx), moment);
        return addWorkSession(tx, request.body);
      });
    },
  );

  app.post("/clock-out", { schema: { response: { 200: WorkSessionSchema } } }, async () => {
    const moment = now();
    runCatchUp(db, moment);
    return inTransaction(db, (tx) => {
      const running = runningOrRefuse(findRunningWorkSession(tx));
      return saveWorkSessionEndedAt(tx, running.id, momentEnded(running, moment));
    });
  });

  app.get(
    "/",
    {
      schema: {
        querystring: z.object({ day: DaySchema }),
        response: { 200: z.array(WorkSessionSchema) },
      },
    },
    async (request) => {
      const moment = now();
      const { day } = request.query;
      return listWorkSessions(db).filter((session) => touchesDay(session, day, moment));
    },
  );

  app.get(
    "/week/:day",
    { schema: { params: WeekParams, response: { 200: WorkWeekSchema } } },
    async (request) => {
      const moment = now();
      const week = periodOf("weekly", request.params.day);
      const { firstDay, lastDay } = week;
      const worked = workedInPeriod(listWorkSessions(db), week, moment);
      const hoursTarget = targetOfWeek(listHoursTargets(db), week);
      return { firstDay, lastDay, ...worked, hoursTarget };
    },
  );

  app.patch(
    "/:id",
    {
      schema: {
        params: WorkSessionParams,
        body: EditWorkSessionSchema,
        response: { 200: WorkSessionSchema },
      },
    },
    async (request) => {
      const moment = now();
      const edit = request.body;
      runCatchUp(db, moment);
      return inTransaction(db, (tx) => {
        const session = sessionOrRefuse(tx, request.params.id);
        refuseSessionEdit(session, edit, listWorkSessions(tx), moment);
        updateWorkSession(tx, session.id, edit);
        return sessionOrRefuse(tx, session.id);
      });
    },
  );

  app.delete(
    "/:id",
    { schema: { params: WorkSessionParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      runCatchUp(db, now());
      inTransaction(db, (tx) => {
        const session = sessionOrRefuse(tx, request.params.id);
        deleteWorkSession(tx, session.id);
      });
      reply.code(204);
    },
  );
};
