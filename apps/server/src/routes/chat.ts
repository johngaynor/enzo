import { Readable } from "node:stream";
import {
  type ChatEvent,
  ChatEventSchema,
  ChatQuestionSchema,
  ChatStatusSchema,
} from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { z } from "zod";
import { answerQuestion, type ChatLog, errorEvent } from "../ai/chat.ts";
import type { ChatModel } from "../ai/model/model.ts";
import type { ChatTool } from "../ai/tools/tool.ts";

export type ChatRouteOptions = {
  now: () => Date;
  model: ChatModel;
  tools: readonly ChatTool[];
  instructions: string;
};

/**
 * POST /api/chat: answers a question as a stream of server-sent events, each a
 * ChatEvent. Once the stream has begun the status is 200, so a failure is an
 * `error` event.
 *
 * GET /api/chat/status: which model answers, and whether questions leave the Mac Studio.
 */
export const chatRoutes: FastifyPluginAsyncZod<ChatRouteOptions> = async (app, options) => {
  const { now, model, tools, instructions } = options;

  app.post(
    "/",
    { schema: { body: ChatQuestionSchema, response: { 200: z.custom<Readable>() } } },
    async (request, reply) => {
      const { conversation, question } = request.body;
      // Nobody reads the rest once the client has gone, so the model stops too.
      const client = new AbortController();
      reply.raw.once("close", () => client.abort());

      const events = answerQuestion({
        model,
        tools,
        instructions,
        conversation,
        question,
        now: now(),
        signal: client.signal,
        log: request.log,
      });
      reply.header("content-type", "text/event-stream");
      reply.header("cache-control", "no-cache");
      return Readable.from(asServerSentEvents(events, request.log));
    },
  );

  app.get("/status", { schema: { response: { 200: ChatStatusSchema } } }, async () => ({
    name: model.name,
    sendsDataOut: model.sendsDataOut,
  }));
};

/** Fastify doesn't check a stream against the response schema, so each event is checked here. */
async function* asServerSentEvents(
  events: AsyncIterable<ChatEvent>,
  log: ChatLog,
): AsyncGenerator<string> {
  for await (const event of events) {
    const checked = ChatEventSchema.safeParse(event);
    if (!checked.success) {
      log.error({ type: event.type }, "A chat event didn't fit its schema");
      yield asServerSentEvent(errorEvent("failed"));
      return;
    }
    yield asServerSentEvent(checked.data);
  }
}

/** JSON has no line breaks of its own, so one `data:` line always holds the whole event. */
function asServerSentEvent(event: ChatEvent): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}
