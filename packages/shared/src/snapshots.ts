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

const CountSchema = z.number().int().nonnegative();

/** What the title of a thing was, with its id. The thing itself may be gone by now. */
const TitledSchema = z.object({ id: IdSchema, title: z.string() });

/** What a daily snapshot shows: how one day stood, with its own copy of every title and date. */
export const DailySnapshotContentSchema = z.object({
  counts: z.object({
    /** How many tasks count for the day, whatever became of them. */
    planned: CountSchema,
    done: CountSchema,
    carriedOver: CountSchema,
    movedByHand: CountSchema,
    deliverablesFinished: CountSchema,
  }),
  /** The tasks that count for the day, each once. */
  tasks: z.array(
    TitledSchema.extend({
      deliverable: TitledSchema.nullable(),
      state: z.enum(["open", "done", "carried_over", "moved_by_hand"]),
      /** The day it went to. `null` for a task that is open, done or moved to unplanned. */
      toDay: DaySchema.nullable(),
    }),
  ),
  deliverablesFinished: z.array(TitledSchema.extend({ dueDate: DaySchema, goal: TitledSchema })),
});
export type DailySnapshotContent = z.infer<typeof DailySnapshotContentSchema>;

/** What GET /api/snapshots/daily/:day answers. */
export const DailySnapshotSchema = z.object({
  kind: z.literal("daily"),
  /** The day itself. */
  periodStart: DaySchema,
  /** Whether it can't change any more. Until then it is worked out from live data. */
  isFrozen: z.boolean(),
  /** Noon, local time, on the next day. */
  freezesAt: MomentSchema,
  content: DailySnapshotContentSchema,
});
export type DailySnapshot = z.infer<typeof DailySnapshotSchema>;

const WeeklyCountsSchema = DailySnapshotContentSchema.shape.counts.pick({
  planned: true,
  done: true,
});

/** What a weekly snapshot shows: how each of its seven days stood, and the deliverables its work went to. */
export const WeeklySnapshotContentSchema = z.object({
  /** The sums of the seven days, so a task carried over counts on each day it was planned for. */
  counts: WeeklyCountsSchema.extend({ deliverablesFinished: CountSchema }),
  /** Monday first. */
  days: z.array(WeeklyCountsSchema.extend({ day: DaySchema })).length(7),
  /** In the order of the days. One finished again on another day is there for each. */
  deliverablesFinished: z.array(TitledSchema.extend({ finishedOn: DaySchema })),
  /** Each deliverable that had a task done or was finished, once, in the order they first come up. */
  deliverablesMovedForward: z.array(
    TitledSchema.extend({
      /** How many of its tasks were done. 0 for one that was only finished. */
      tasksDone: CountSchema,
    }),
  ),
});
export type WeeklySnapshotContent = z.infer<typeof WeeklySnapshotContentSchema>;

/** What GET /api/snapshots/weekly/:day answers. */
export const WeeklySnapshotSchema = z.object({
  kind: z.literal("weekly"),
  /** The Monday of the week. */
  periodStart: DaySchema,
  /** Whether it can't change any more. */
  isFrozen: z.boolean(),
  /** Noon, local time, on the next Monday. */
  freezesAt: MomentSchema,
  content: WeeklySnapshotContentSchema,
});
export type WeeklySnapshot = z.infer<typeof WeeklySnapshotSchema>;

/** What GET /api/snapshots/daily answers. */
export const DailySnapshotDaysSchema = z.object({
  /** Every day that has a frozen snapshot, newest first. */
  days: z.array(DaySchema),
});
export type DailySnapshotDays = z.infer<typeof DailySnapshotDaysSchema>;
