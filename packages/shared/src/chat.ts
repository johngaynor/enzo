import { z } from "zod";
import { IdSchema, MomentSchema } from "./api.ts";

/** How many questions one conversation holds, whatever became of their answers. */
export const MAX_TURNS = 40;

/** One message of a conversation.`source` says what Enzo read to answer, and only Enzo's have it. */
export const ChatMessageSchema = z.object({
  from: z.enum(["john", "enzo"]),
  text: z.string().min(1, "A message can't be empty"),
  source: z.string().optional(),
});
export type ChatMessage = z.infer<typeof ChatMessageSchema>;

/**
 * What is sent to ask Enzo something. The server has the earlier turns. With no
 * `conversationId`, the question starts a new conversation.
 */
export const ChatQuestionSchema = z.object({
  conversationId: IdSchema.optional(),
  question: z.string().trim().min(1, "A question can't be empty"),
});
export type ChatQuestion = z.infer<typeof ChatQuestionSchema>;

/** A conversation by itself, without what was said in it. */
export const ConversationSchema = z.object({
  id: IdSchema,
  startedAt: MomentSchema,
});
export type Conversation = z.infer<typeof ConversationSchema>;

/** One saved message. A turn is one question with its answer, counted from 1. */
export const SavedMessageSchema = z
  .object({
    id: IdSchema,
    conversationId: IdSchema,
    turn: z.number().int().positive(),
    // The database lists these and the states too, in apps/server/src/db/schema.ts.
    from: z.enum(["john", "enzo"]),
    /** Empty only for an answer that stopped or failed before its first word. */
    text: z.string(),
    /** What Enzo read to answer, or `null` for none. */
    source: z.string().nullable(),
    /** What became of an answer. `null` for a question. */
    state: z.enum(["finished", "stopped", "failed"]).nullable(),
  })
  .refine(({ text, state }) => text !== "" || state === "stopped" || state === "failed", {
    path: ["text"],
    message: "Only an unfinished answer can be empty",
  })
  .refine(({ from, state }) => (from === "john") === (state === null), {
    path: ["state"],
    message: "An answer has a state and a question has none",
  });
export type SavedMessage = z.infer<typeof SavedMessageSchema>;

/** A change that an answer proposed. Only `confirmed` ones are made. An `undone` one was, and was taken back. */
export const ChatChangeSchema = z.object({
  id: IdSchema,
  /** What it does, for a person, such as `Add the task "Book the physio" on Wed 6 Jan`. */
  summary: z.string().min(1),
  // The database lists these too, in apps/server/src/db/schema.ts.
  state: z.enum(["waiting", "confirmed", "cancelled", "undone"]),
  /** Only on a confirmed change that has a record of the rows it touched, which undoing needs. */
  canUndo: z.literal(true).optional(),
  /** Only on a change that deletes something, whatever its state. */
  deletes: z.literal(true).optional(),
});
export type ChatChange = z.infer<typeof ChatChangeSchema>;

/** A proposed change with all that is saved of it. */
export const SavedChatChangeSchema = ChatChangeSchema.omit({ canUndo: true, deletes: true })
  .extend({
    conversationId: IdSchema,
    turn: z.number().int().positive(),
    /** Its place within its answer, from 0. */
    place: z.number().int().nonnegative(),
    /** The chat tool that proposed it. */
    tool: z.string(),
    /** What the tool was given, once checked. Each tool has its own. */
    input: z.unknown(),
    /** When it was confirmed or cancelled, or `null` while it waits. Undoing it leaves this as it is. */
    decidedAt: MomentSchema.nullable(),
  })
  .refine(({ state, decidedAt }) => (state === "waiting") === (decidedAt === null), {
    path: ["decidedAt"],
    message: "Only a change that waits has no moment of decision",
  });
export type SavedChatChange = z.infer<typeof SavedChatChangeSchema>;

/** A row as its table holds it, by the names that the export gives its columns. */
const PlanRowSchema = z.record(z.string(), z.union([z.string(), z.number(), z.null()]));
export type PlanRow = z.infer<typeof PlanRowSchema>;

/** One row that a confirm added, changed or removed. */
export const RecordedRowSchema = z.object({
  /** The row's table, as the export names it. */
  table: z.enum([
    "goals",
    "goalDateChanges",
    "deliverables",
    "deliverableDateChanges",
    "tasks",
    "taskMoves",
  ]),
  id: IdSchema,
  /** The row before the confirm, or `null` for one that it added. */
  before: PlanRowSchema.nullable(),
  /** The row after the confirm, or `null` for one that it removed. */
  after: PlanRowSchema.nullable(),
});
export type RecordedRow = z.infer<typeof RecordedRowSchema>;

/** Every row that confirming one answer's changes touched, which undoing them goes by. */
export const ChatUndoRecordSchema = z.object({
  id: IdSchema,
  conversationId: IdSchema,
  turn: z.number().int().positive(),
  rows: z.array(RecordedRowSchema),
});
export type ChatUndoRecord = z.infer<typeof ChatUndoRecordSchema>;

/** What is sent to confirm, cancel or undo all that one answer proposed. */
export const AnswerChangesSchema = z.object({
  conversationId: IdSchema,
  turn: z.number().int().positive(),
});
export type AnswerChanges = z.infer<typeof AnswerChangesSchema>;

/** A saved message as the API gives it. Only an answer that proposed something has `changes`. */
export const ConversationMessageSchema = SavedMessageSchema.safeExtend({
  changes: z.array(ChatChangeSchema).optional(),
});
export type ConversationMessage = z.infer<typeof ConversationMessageSchema>;

/** A conversation as the API lists it. */
export const ConversationSummarySchema = ConversationSchema.extend({
  firstQuestion: z.string(),
  /** Whether a change is confirmed in it, which can't be undone once the conversation is deleted. */
  hasConfirmedChange: z.boolean(),
});
export type ConversationSummary = z.infer<typeof ConversationSummarySchema>;

/**
 * A conversation as the API gives it alone, with its messages by turn, the
 * question before its answer. A turn has no answer while Enzo is still
 * answering, or when the server went down before the end.
 */
export const ConversationDetailSchema = ConversationSchema.extend({
  messages: z.array(ConversationMessageSchema),
});
export type ConversationDetail = z.infer<typeof ConversationDetailSchema>;

const TokenCountSchema = z.number().int().nonnegative().nullable();

/** One call to the model. Both counts are `null` when the call ended before the model gave them. */
export const TokenUseSchema = z
  .object({
    id: IdSchema,
    calledAt: MomentSchema,
    /** The model's name. */
    model: z.string(),
    tokensIn: TokenCountSchema,
    tokensOut: TokenCountSchema,
  })
  .refine(({ tokensIn, tokensOut }) => (tokensIn === null) === (tokensOut === null), {
    path: ["tokensOut"],
    message: "A call has both counts or neither",
  });
export type TokenUse = z.infer<typeof TokenUseSchema>;

/** Every way a question can end with no finished answer. */
export const ChatErrorKindSchema = z.enum([
  "unreachable",
  "bad_key",
  "over_limit",
  "refused",
  "cut_off",
  "too_many_rounds",
  "ai_off",
  "failed",
]);
export type ChatErrorKind = z.infer<typeof ChatErrorKindSchema>;

/**
 * One event of a streamed answer. The first is the `conversation`, whose id the
 * next question is sent with, and the turn that this question was saved as.
 * `text` is the next piece of the answer, and `status` says what Enzo is doing.
 * The stream ends with one `done`, which holds the whole answer and the changes
 * that it proposed, or one `error`, whose `message` is a sentence for a person. With
 * an `error`, the text that came before it is no finished answer.
 */
export const ChatEventSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("conversation"),
    id: IdSchema,
    turn: z.number().int().positive(),
  }),
  z.object({ type: z.literal("text"), text: z.string() }),
  z.object({ type: z.literal("status"), text: z.string() }),
  z.object({
    type: z.literal("done"),
    message: ChatMessageSchema.extend({
      from: z.literal("enzo"),
      changes: z.array(ChatChangeSchema).optional(),
    }),
  }),
  z.object({ type: z.literal("error"), kind: ChatErrorKindSchema, message: z.string() }),
]);
export type ChatEvent = z.infer<typeof ChatEventSchema>;

/** Whether the file of the provider's key is there, and can be used. */
export const KeyStateSchema = z.enum(["present", "missing", "unusable"]);
export type KeyState = z.infer<typeof KeyStateSchema>;

/** What John reads when what he typed can't be a key. */
export const KEY_RULE = "Enter the key as one run of letters, digits and signs, with no spaces.";

/** A key of Anthropic's: one run of visible ASCII, which a header can hold. */
export const AnthropicKeySchema = z.string().regex(/^[\x21-\x7e]{1,512}$/, KEY_RULE);

/** What is sent to save Anthropic's key. It only ever goes to the server, and never comes back. */
export const SaveKeySchema = z.object({ key: AnthropicKeySchema });
export type SaveKey = z.infer<typeof SaveKeySchema>;

/** A model that John can pick to answer the chat. */
export const ModelChoiceSchema = z.object({
  /**
   * The model's id as Anthropic has it, or `local:` and its id for the one on this Mac.
   * The setting `chat-model` holds it.
   */
  id: z.string(),
  /** What a person calls the model, or its id when it has no such name. */
  name: z.string(),
  /** Only on the model that runs on the Mac Studio, which needs no Anthropic key. */
  runsOnThisMac: z.literal(true).optional(),
});
export type ModelChoice = z.infer<typeof ModelChoiceSchema>;

/**
 * Which model answers, whether a question leaves the Mac Studio on its way to it,
 * how its key is, which models John can pick, and whether a question can be dictated.
 * It never holds the key.
 */
export const ChatStatusSchema = z.object({
  /** The model's name in the token records. */
  name: z.string(),
  /** What a person calls the model. */
  displayName: z.string(),
  /** The company that questions are sent to, or `null` for the stand-in and for a model on this Mac. */
  provider: z.string().nullable(),
  sendsDataOut: z.boolean(),
  /** Whether a real model on the Mac Studio answers. It is false for the stand-in, which is no model. */
  runsOnThisMac: z.boolean(),
  keyState: KeyStateSchema,
  /** The full path of the key's file, which need not exist. */
  keyFile: z.string(),
  /** The models to pick from, in the order to list them, also while there is no key. */
  models: z.array(ModelChoiceSchema),
  /** Whether whisper.cpp is set up on the Mac, so that POST /api/transcriptions answers. */
  canTranscribe: z.boolean(),
});
export type ChatStatus = z.infer<typeof ChatStatusSchema>;

/** What the chat has cost this month, worked out from the tokens that its calls used. */
export const ChatCostSchema = z.object({
  /** Not rounded. `dollarsText` writes it. */
  dollars: z.number().nonnegative(),
  /** The ids of Anthropic's models that were called and have no price, so `dollars` leaves them out. */
  unpricedModels: z.array(z.string()),
});
export type ChatCost = z.infer<typeof ChatCostSchema>;
