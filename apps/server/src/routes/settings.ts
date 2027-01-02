import {
  OnOffSettingNameSchema,
  SetMonthlyLimitSchema,
  SetOnOffSettingSchema,
  SettingNameSchema,
  SettingSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import type { Db } from "../db/open.ts";
import { getSetting, setSetting } from "../db/settings.ts";

export type SettingRouteOptions = {
  db: Db;
};

/**
 * /api/settings: what John has set, with the default of each setting he hasn't changed.
 * A body schema can't see the name, so a setting that isn't on or off has a PUT of its own.
 */
export const settingRoutes: FastifyPluginAsyncZod<SettingRouteOptions> = async (app, options) => {
  const { db } = options;

  app.get("/", { schema: { response: { 200: z.array(SettingSchema) } } }, async () =>
    SettingNameSchema.options.map((name) => getSetting(db, name)),
  );

  app.put(
    "/:name",
    {
      schema: {
        params: z.object({ name: OnOffSettingNameSchema }),
        body: SetOnOffSettingSchema,
        response: { 200: SettingSchema },
      },
    },
    async (request) => {
      const { name } = request.params;
      setSetting(db, name, request.body.value);
      return getSetting(db, name);
    },
  );

  app.put(
    "/ai-monthly-limit",
    { schema: { body: SetMonthlyLimitSchema, response: { 200: SettingSchema } } },
    async (request) => {
      setSetting(db, "ai-monthly-limit", request.body.value);
      return getSetting(db, "ai-monthly-limit");
    },
  );
};
