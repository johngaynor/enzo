import { dayOf, ExportSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { readEveryTable } from "../db/export.ts";
import type { Db } from "../db/open.ts";
import { runCarryOver } from "../jobs/carryOver.ts";

export type ExportRouteOptions = {
  db: Db;
  now: () => Date;
};

/** GET /api/export: all of John's data, as one JSON file that the browser saves. */
export const exportRoutes: FastifyPluginAsyncZod<ExportRouteOptions> = async (app, options) => {
  const { db, now } = options;

  app.get("/", { schema: { response: { 200: ExportSchema } } }, async (_request, reply) => {
    const moment = now();
    runCarryOver(db, moment);
    const rows = readEveryTable(db);
    reply.header("content-disposition", `attachment; filename="enzo-export-${dayOf(moment)}.json"`);
    return { exportedAt: moment.toISOString(), ...rows };
  });
};
