import { dayOf, HealthSchema, isDayOpen } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { type Db, pingDatabase } from "../db/open.ts";

export type HealthRouteOptions = {
  db: Db;
  now: () => Date;
};

/** GET /api/health: the server is up, its database answers, and which day it is. */
export const healthRoutes: FastifyPluginAsyncZod<HealthRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.get("/", { schema: { response: { 200: HealthSchema } } }, async () => {
    pingDatabase(db);
    const moment = now();
    const today = dayOf(moment);
    return { ok: true as const, today, todayIsOpen: isDayOpen(today, moment) };
  });
};
