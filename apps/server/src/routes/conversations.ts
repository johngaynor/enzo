import { ConversationDetailSchema, ConversationSummarySchema, IdSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import {
  deleteConversation,
  findConversation,
  listConversations,
  listMessages,
} from "../db/conversations.ts";
import type { Db } from "../db/open.ts";
import { NotFoundError } from "../domain/errors.ts";

export type ConversationRouteOptions = {
  db: Db;
};

const ConversationParams = z.object({ id: z.coerce.number().pipe(IdSchema) });

function noSuchConversation(): NotFoundError {
  return new NotFoundError("There is no conversation with that number.");
}

/**
 * /api/conversations: list the saved conversations, read one and delete one.
 * POST /api/chat starts one and adds to it.
 */
export const conversationRoutes: FastifyPluginAsyncZod<ConversationRouteOptions> = async (
  app,
  options,
) => {
  const { db } = options;

  app.get("/", { schema: { response: { 200: z.array(ConversationSummarySchema) } } }, async () =>
    listConversations(db),
  );

  app.get(
    "/:id",
    { schema: { params: ConversationParams, response: { 200: ConversationDetailSchema } } },
    async (request) => {
      const conversation = findConversation(db, request.params.id);
      if (!conversation) {
        throw noSuchConversation();
      }
      return { ...conversation, messages: listMessages(db, conversation.id) };
    },
  );

  app.delete(
    "/:id",
    { schema: { params: ConversationParams, response: { 204: z.undefined() } } },
    async (request, reply) => {
      if (!deleteConversation(db, request.params.id)) {
        throw noSuchConversation();
      }
      reply.code(204);
    },
  );
};
