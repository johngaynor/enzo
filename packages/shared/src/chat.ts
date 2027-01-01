import { z } from "zod";

/** One message of a conversation. `source` says what Enzo read to answer, and only Enzo's have it. */
export const ChatMessageSchema = z.object({
  from: z.enum(["john", "enzo"]),
  text: z.string().min(1, "A message can't be empty"),
  source: z.string().optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

/** What is sent to ask Enzo something: the conversation so far, oldest first, and the new question. */
export const ChatQuestionSchema = z.object({
  conversation: z.array(ChatMessageSchema),
  question: z.string().trim().min(1, "A question can't be empty"),
});
export type ChatQuestion = z.infer<typeof ChatQuestionSchema>;

/** Every way a question can end with no finished answer. */
export const ChatErrorKindSchema = z.enum([
  "unreachable",
  "bad_key",
  "over_limit",
  "refused",
  "cut_off",
  "too_many_rounds",
  "failed",
]);
export type ChatErrorKind = z.infer<typeof ChatErrorKindSchema>;

/**
 * One event of a streamed answer. `text` is the next piece of it, and `status`
 * says what Enzo is doing. The stream ends with one `done`, which holds the
 * whole answer, or one `error`, whose `message` is a sentence for a person.
 * With an `error`, the text that came before it is no finished answer.
 */
export const ChatEventSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("status"), text: z.string() }),
  z.object({
    type: z.literal("done"),
    message: ChatMessageSchema.extend({ from: z.literal("enzo") }),
  }),
  z.object({ type: z.literal("error"), kind: ChatErrorKindSchema, message: z.string() }),
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

/** Which model answers, and whether a question leaves the Mac Studio on its way to it. */
export const ChatStatusSchema = z.object({ name: z.string(), sendsDataOut: z.boolean() });
export type ChatStatus = z.infer<typeof ChatStatusSchema>;
