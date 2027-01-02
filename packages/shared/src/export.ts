import { z } from "zod";
import { MomentSchema } from "./api.ts";
import {
  ChatUndoRecordSchema,
  ConversationSchema,
  SavedChatChangeSchema,
  SavedMessageSchema,
  TokenUseSchema,
} from "./chat.ts";
import { DeliverableDateChangeSchema, DeliverableSchema } from "./deliverables.ts";
import { GoalDateChangeSchema, GoalSchema } from "./goals.ts";
import { SettingSchema } from "./settings.ts";
import { SnapshotSchema, WorkSnapshotSchema } from "./snapshots.ts";
import {
  StressContributorSchema,
  StressRatingContributorSchema,
  StressRatingSchema,
} from "./stress.ts";
import { TaskMoveSchema, TaskSchema } from "./tasks.ts";
import { HoursTargetSchema, WorkSessionSchema } from "./work.ts";

/** A small fact the server keeps about itself, which is found by its key and has no id. */
export const AppMetaSchema = z.object({
  key: z.string(),
  value: z.string(),
});
export type AppMeta = z.infer<typeof AppMetaSchema>;

/** What GET /api/export answers: every row of every table, in one list for each. */
export const ExportSchema = z.object({
  exportedAt: MomentSchema,
  goals: z.array(GoalSchema),
  goalDateChanges: z.array(GoalDateChangeSchema),
  deliverables: z.array(DeliverableSchema),
  deliverableDateChanges: z.array(DeliverableDateChangeSchema),
  tasks: z.array(TaskSchema),
  taskMoves: z.array(TaskMoveSchema),
  workSessions: z.array(WorkSessionSchema),
  hoursTargets: z.array(HoursTargetSchema),
  stressRatings: z.array(StressRatingSchema),
  stressContributors: z.array(StressContributorSchema),
  stressRatingContributors: z.array(StressRatingContributorSchema),
  snapshots: z.array(SnapshotSchema),
  workSnapshots: z.array(WorkSnapshotSchema),
  conversations: z.array(ConversationSchema),
  conversationMessages: z.array(SavedMessageSchema),
  chatChanges: z.array(SavedChatChangeSchema),
  chatUndoRecords: z.array(ChatUndoRecordSchema),
  tokenUses: z.array(TokenUseSchema),
  settings: z.array(SettingSchema),
  appMeta: z.array(AppMetaSchema),
});
export type Export = z.infer<typeof ExportSchema>;
