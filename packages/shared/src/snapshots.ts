import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema } from "./api.ts";
import { GoalProgressSchema, GoalStatusSchema, GoalWithStatusSchema } from "./goals.ts";
import { NamedContributorSchema, StressRatingSchema } from "./stress.ts";
import { HoursTargetSchema, WorkWeekSchema } from "./work.ts";

/** A frozen day, week, month or quarter, with its own copy of all it shows of the plans. */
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

/** The work part of a frozen week or month. It is kept apart from the plans, so that no reader of those gets it. */
export const WorkSnapshotSchema = z.object({
  id: IdSchema,
  // The database lists these too, in apps/server/src/db/schema.ts.
  kind: z.enum(["weekly", "monthly"]),
  /** The first day of its period. */
  periodStart: DaySchema,
  frozenAt: MomentSchema,
  content: z.unknown(),
});
export type WorkSnapshot = z.infer<typeof WorkSnapshotSchema>;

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

/**
 * What a weekly snapshot shows: how each of its seven days stood, the deliverables its work
 * went to, and those that fell behind.
 */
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
  /** Every deliverable whose due date was moved later or that became overdue, each once. */
  deliverablesSlipped: z.array(
    TitledSchema.extend({
      /**
       * The due date as the week began, and the later one as it ended, or now in the
       * week in progress. `null` when it isn't later.
       */
      dueDateMoved: z.object({ from: DaySchema, to: DaySchema }).nullable(),
      /** The latest day on which it was newly overdue. `null` when there is none. */
      becameOverdueOn: DaySchema.nullable(),
    }),
  ),
});
export type WeeklySnapshotContent = z.infer<typeof WeeklySnapshotContentSchema>;

/**
 * The work part of a weekly snapshot: how long was worked, the target that applied, and how
 * stressful it was, with what added to the stress and what relieved it. It has no note,
 * since a note stays with its live rating.
 */
export const WeeklySnapshotWorkSchema = WorkWeekSchema.pick({
  days: true,
  workedMs: true,
  hoursTarget: true,
}).extend({
  /** Oldest first. */
  ratings: z.array(
    StressRatingSchema.pick({ level: true, ratedAt: true }).extend({
      // A snapshot saved before these were kept has neither side, and reads as having none.
      /** What added to the stress, by the names as they were when the snapshot was saved. */
      adding: z.array(NamedContributorSchema).default([]),
      /** What relieved it, named in the same way. */
      relieving: z.array(NamedContributorSchema).default([]),
    }),
  ),
});
export type WeeklySnapshotWork = z.infer<typeof WeeklySnapshotWorkSchema>;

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
  /** `null` for a frozen week whose snapshot was saved with no work part. */
  work: WeeklySnapshotWorkSchema.nullable(),
});
export type WeeklySnapshot = z.infer<typeof WeeklySnapshotSchema>;

/**
 * What a quarterly snapshot shows: what became of each goal. One that had ended before
 * the quarter began is there only when its status or target date changed in it.
 */
export const QuarterlySnapshotContentSchema = z.object({
  counts: z.object({
    achieved: CountSchema,
    missed: CountSchema,
    dropped: CountSchema,
    /** In a quarter that has ended, the goals that go on into the next. */
    active: CountSchema,
    /** How many had their target date changed. Each is also counted under its status. */
    changed: CountSchema,
  }),
  /** Each once, by target date and then id. */
  goals: z.array(
    TitledSchema.extend({
      /** As the quarter ended, or now in the quarter in progress. So is the status. */
      targetDate: DaySchema,
      status: GoalStatusSchema,
      /** The day it was achieved or dropped, or the target date of a missed one. */
      endedOn: DaySchema.nullable(),
      /**
       * The target date as the quarter began, and as it ended, or now in the quarter in
       * progress. `null` when they are the same.
       */
      targetDateChanged: z.object({ from: DaySchema, to: DaySchema }).nullable(),
      /**
       * The deliverables finished before the quarter's first day. The total is the same as
       * at the end, so it also has those added in the quarter.
       */
      progressAtStart: GoalProgressSchema,
      /** The deliverables finished by the quarter's last day, or by now in the quarter in progress. */
      progressAtEnd: GoalProgressSchema,
    }),
  ),
});
export type QuarterlySnapshotContent = z.infer<typeof QuarterlySnapshotContentSchema>;

/** What GET /api/snapshots/quarterly/:day answers. */
export const QuarterlySnapshotSchema = z.object({
  kind: z.literal("quarterly"),
  /** The first day of the quarter. */
  periodStart: DaySchema,
  /** Whether it can't change any more. */
  isFrozen: z.boolean(),
  /** Noon, local time, on the first day of the next quarter. */
  freezesAt: MomentSchema,
  content: QuarterlySnapshotContentSchema,
});
export type QuarterlySnapshot = z.infer<typeof QuarterlySnapshotSchema>;

/**
 * What a monthly snapshot shows: what was due in the month, how much of it was delivered,
 * the due dates moved in it, and how each goal stood.
 */
export const MonthlySnapshotContentSchema = z.object({
  counts: z.object({
    /** How many deliverables are due in the month. */
    due: CountSchema,
    /** How many of those are finished, whenever that was. */
    delivered: CountSchema,
  }),
  /** Each deliverable due in the month, once, by due date and then id. */
  deliverablesDue: z.array(
    TitledSchema.extend({
      dueDate: DaySchema,
      /** `null` for one that wasn't finished by the end of the month. */
      finishedOn: DaySchema.nullable(),
    }),
  ),
  /**
   * Each deliverable whose due date was moved in the month, later or earlier, once, by
   * start date and then id. It needn't be due in the month. One put back isn't there.
   */
  dueDatesMoved: z.array(
    TitledSchema.extend({
      /** The due date as the month began, or its first one if it was added later. */
      from: DaySchema,
      /** The due date as the month ended, or now in the month in progress. */
      to: DaySchema,
    }),
  ),
  /**
   * How each goal stood as the month ended, or stands now in the month in progress, once,
   * by target date and then id. One that had ended before the month, and is still as it
   * was then, is left out.
   */
  goals: z.array(
    GoalWithStatusSchema.pick({
      id: true,
      title: true,
      targetDate: true,
      status: true,
      progress: true,
      pace: true,
    }),
  ),
});
export type MonthlySnapshotContent = z.infer<typeof MonthlySnapshotContentSchema>;

/**
 * The work part of a monthly snapshot: how long was worked, the targets that applied, and
 * how stressful it was. It has no note, as that of a week has none.
 */
export const MonthlySnapshotWorkSchema = WeeklySnapshotWorkSchema.pick({
  workedMs: true,
  ratings: true,
}).extend({
  /** Each day of the month, also one with no work. */
  days: z.array(WorkWeekSchema.shape.days.element),
  /**
   * The target of each week that has a day in the month, in order. The target is weekly, so
   * the month has none of its own.
   */
  hoursTargets: z.array(
    z.object({
      /** The Monday of the week, which can be in the month before. */
      firstDay: DaySchema,
      /** The hours to work that applied to the week, or `null` for no target. */
      hoursPerWeek: HoursTargetSchema.shape.hoursPerWeek,
    }),
  ),
});
export type MonthlySnapshotWork = z.infer<typeof MonthlySnapshotWorkSchema>;

/** What GET /api/snapshots/monthly/:day answers. */
export const MonthlySnapshotSchema = z.object({
  kind: z.literal("monthly"),
  /** The 1st of the month. */
  periodStart: DaySchema,
  /** Whether it can't change any more. */
  isFrozen: z.boolean(),
  /** Noon, local time, on the 1st of the next month. */
  freezesAt: MomentSchema,
  content: MonthlySnapshotContentSchema,
  /** `null` for a frozen month whose snapshot was saved with no work part. */
  work: MonthlySnapshotWorkSchema.nullable(),
});
export type MonthlySnapshot = z.infer<typeof MonthlySnapshotSchema>;

/** What GET /api/snapshots/daily answers. */
export const DailySnapshotDaysSchema = z.object({
  /** Every day that has a frozen snapshot, newest first. */
  days: z.array(DaySchema),
});
export type DailySnapshotDays = z.infer<typeof DailySnapshotDaysSchema>;

/** What GET /api/snapshots/weekly answers. */
export const WeeklySnapshotWeeksSchema = z.object({
  /** The Monday of every week that has a frozen snapshot, newest first. */
  weeks: z.array(DaySchema),
});
export type WeeklySnapshotWeeks = z.infer<typeof WeeklySnapshotWeeksSchema>;

/** What GET /api/snapshots/monthly answers. */
export const MonthlySnapshotMonthsSchema = z.object({
  /** The 1st of every month that has a frozen snapshot, newest first. */
  months: z.array(DaySchema),
});
export type MonthlySnapshotMonths = z.infer<typeof MonthlySnapshotMonthsSchema>;

/** What GET /api/snapshots/quarterly answers. */
export const QuarterlySnapshotQuartersSchema = z.object({
  /** The first day of every quarter that has a frozen snapshot, newest first. */
  quarters: z.array(DaySchema),
});
export type QuarterlySnapshotQuarters = z.infer<typeof QuarterlySnapshotQuartersSchema>;
