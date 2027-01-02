import {
  API_ERROR_CODES,
  OnOffSettingNameSchema,
  SetMonthlyLimitSchema,
  SetOnOffSettingSchema,
  SetSettingSchema,
  type Setting,
  SettingNameSchema,
  SettingSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { modelChoices } from "../ai/model/anthropic.ts";
import type { Db } from "../db/open.ts";
import { getChatModel, getSetting, setSetting } from "../db/settings.ts";
import type { LocalModel } from "../domain/chatModel.ts";
import { AppError } from "../domain/errors.ts";

export type SettingRouteOptions = {
  db: Db;
  /** The id of the chat's model until John picks one. */
  configuredModel: string;
  /** The model on this Mac, which is a choice too. */
  localModel: LocalModel | undefined;
};

/**
 * /api/settings: what John has set, with the default of each setting he hasn't changed.
 * A body schema can't see the name, so a setting that isn't on or off has a PUT of its own.
 */
export const settingRoutes: FastifyPluginAsyncZod<SettingRouteOptions> = async (app, options) => {
  const { db, configuredModel, localModel } = options;
  const chatModel = (): Setting => ({
    name: "chat-model",
    value: getChatModel(db, configuredModel, localModel),
  });

  app.get("/", { schema: { response: { 200: z.array(SettingSchema) } } }, async () =>
    SettingNameSchema.options.map((name) =>
      name === "chat-model" ? chatModel() : getSetting(db, name),
    ),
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

  app.put(
    "/chat-model",
    { schema: { body: SetSettingSchema, response: { 200: SettingSchema } } },
    async (request) => {
      const { value } = request.body;
      const choices = modelChoices(localModel, configuredModel, chatModel().value);
      if (!choices.some(({ id }) => id === value)) {
        // It doesn't say what was sent, which can be a key that was pasted in the wrong place.
        throw new AppError(400, API_ERROR_CODES.invalidInput, "Enzo doesn't offer that model.");
      }
      setSetting(db, "chat-model", value);
      return chatModel();
    },
  );
};
