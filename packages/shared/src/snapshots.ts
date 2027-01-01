import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema } from "./api.ts";

/** A frozen day, week, month or quarter, with its own copy of all it shows. */
export const SnapshotSchema = z.object({
  id: IdSchema,
  // The database lists these too, in apps/server/src/db/schema.ts.
  kind: z.enum(["daily", "weekly", "monthly", "quarterly"]),
  /** The first day of its period. */
  periodStart: DaySchema,
  frozenAt: MomentSchema,
  content: z.unknown(),
});
export type Snapshot = z.infer<typeof SnapshotSchema>;
