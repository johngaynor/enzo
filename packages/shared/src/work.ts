import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema } from "./api.ts";
import { type Day, dayOf, localDate, parts } from "./days.ts";
import { type Period, periodOf } from "./periods.ts";

/** With no end yet, or with only one of the two times, there is nothing to compare. */
export function isEndOnOrAfterStart(session: {
  startedAt?: string | undefined;
  endedAt?: string | null | undefined;
}): boolean {
  const { startedAt, endedAt } = session;
  if (startedAt === undefined || endedAt === undefined || endedAt === null) {
    return true;
  }
  // Not compared as text: moments may differ in how many decimals they have.
  // A moment that isn't one has an issue of its own, and compares as false.
  return !(Date.parse(endedAt) < Date.parse(startedAt));
}

/** What a person is told when the two times don't fit. */
export const SESSION_END_BEFORE_START = "A session can't end before it starts";

// Each schema gets an object of its own, since Zod empties the message of the one it is given.
const endBeforeStartIssue = () => ({ path: ["endedAt"], message: SESSION_END_BEFORE_START });

/** A stretch of work, as times only. `endedAt` is `null` while the session runs. */
export const WorkSessionSchema = z
  .object({
    id: IdSchema,
    startedAt: MomentSchema,
    endedAt: MomentSchema.nullable(),
  })
  .refine(isEndOnOrAfterStart, endBeforeStartIssue());
export type WorkSession = z.infer<typeof WorkSessionSchema>;

/** A moment that is sent in, given back in the form of `toISOString()`, the one the database takes. */
const MomentInputSchema = MomentSchema.transform((text) => new Date(text).toISOString());

/** What is sent to add a session by hand. It has an end, since only clock in starts a running one. */
export const NewWorkSessionSchema = z
  .object({ startedAt: MomentInputSchema, endedAt: MomentInputSchema })
  .refine(isEndOnOrAfterStart, endBeforeStartIssue());
export type NewWorkSession = z.infer<typeof NewWorkSessionSchema>;

/**
 * What is sent to edit a session. A time that is left out stays as it is, and
 * neither can be `null`, so a finished session can't be set running again. An edit
 * of only one time can't be checked against the other here. The server checks it
 * against the saved one, and answers 409 with the code `end_before_start` if the
 * two don't fit.
 */
export const EditWorkSessionSchema = z
  .object({ startedAt: MomentInputSchema.optional(), endedAt: MomentInputSchema.optional() })
  .refine(isEndOnOrAfterStart, endBeforeStartIssue());
export type EditWorkSession = z.infer<typeof EditWorkSessionSchema>;

/** A time worked, in whole milliseconds, so that the days of a week always add up to its total. */
const WorkedMsSchema = z.number().int().nonnegative();

/** The hours to work each week from a day on, or `null` for no target from that day on. */
export const HoursTargetSchema = z.object({
  id: IdSchema,
  // The database checks these limits too, in apps/server/src/db/schema.ts. A week has 168 hours.
  hoursPerWeek: z.number().positive().max(168).nullable(),
  appliesFrom: DaySchema,
});
export type HoursTarget = z.infer<typeof HoursTargetSchema>;

/**
 * What is sent to set the hours target, or to clear it with `null`. The server
 * sets the day it applies from, the Monday of the current week.
 */
export const SetHoursTargetSchema = z.object({
  hoursPerWeek: HoursTargetSchema.shape.hoursPerWeek,
});
export type SetHoursTarget = z.infer<typeof SetHoursTargetSchema>;

/** What GET /api/work-sessions/week/:day answers: how long was worked in a week, and its target. */
export const WorkWeekSchema = z.object({
  /** The Monday of the week. */
  firstDay: DaySchema,
  /** The Sunday of the week. */
  lastDay: DaySchema,
  /** Each day from Monday to Sunday, also one with no work. */
  days: z.array(z.object({ day: DaySchema, workedMs: WorkedMsSchema })).length(7),
  /** The sum of the days. */
  workedMs: WorkedMsSchema,
  /** The hours to work that applied to the week, or `null` for no target. */
  hoursTarget: HoursTargetSchema.shape.hoursPerWeek,
});
export type WorkWeek = z.infer<typeof WorkWeekSchema>;

/** How stressful work felt at a moment, from 1, the lowest, to 5. */
export const StressRatingSchema = z.object({
  id: IdSchema,
  // The database checks these limits too, in apps/server/src/db/schema.ts.
  level: z.number().int().min(1).max(5),
  ratedAt: MomentSchema,
  note: z.string().nullable(),
});
export type StressRating = z.infer<typeof StressRatingSchema>;

/**
 * What is sent to save a stress rating. The server sets its time. The spaces
 * around a note are dropped, and one with nothing left is `null`.
 */
export const NewStressRatingSchema = z.object({
  level: StressRatingSchema.shape.level,
  note: z
    .string()
    .trim()
    .nullish()
    .transform((note) => note || null),
});
export type NewStressRating = z.infer<typeof NewStressRatingSchema>;

/** What GET /api/stress-ratings/week/:day answers: how stressful a week was. */
export const StressWeekSchema = z.object({
  /** The Monday of the week. */
  firstDay: DaySchema,
  /** The Sunday of the week. */
  lastDay: DaySchema,
  /** How many ratings were made in the week. */
  count: z.number().int().nonnegative(),
  /** The lowest level among them. `null` when there are none, and so is the highest. */
  lowest: StressRatingSchema.shape.level.nullable(),
  highest: StressRatingSchema.shape.level.nullable(),
});
export type StressWeek = z.infer<typeof StressWeekSchema>;

/**
 * What is sent to edit a stress rating. A field that is left out stays as it is,
 * and a note of `null`, or with only spaces, takes the note away. Its time can't
 * be changed.
 */
export const EditStressRatingSchema = z.object({
  level: StressRatingSchema.shape.level.optional(),
  // Not the note of NewStressRatingSchema, which makes one that is left out `null`.
  note: z
    .string()
    .trim()
    .transform((note) => note || null)
    .nullable()
    .optional(),
});
export type EditStressRating = z.infer<typeof EditStressRatingSchema>;

/** The part of a session that falls on one day, with the day and the week that it counts for. */
export type SessionPart = { day: Day; week: Period; startedAt: string; endedAt: string };

/**
 * A session split at each midnight, local time, in order. A running one goes up
 * to `now`. There is always at least one part, which has no length when the
 * session has none, or when the clock has gone back past its start.
 */
export function splitSession(
  session: Pick<WorkSession, "startedAt" | "endedAt">,
  now: Date,
): SessionPart[] {
  let from = new Date(session.startedAt);
  const end = session.endedAt === null ? now : new Date(session.endedAt);
  const split: SessionPart[] = [];
  do {
    const day = dayOf(from);
    const [year, month, date] = parts(day);
    // The start of the next day, and not 24 hours on, since a day can have 23 or 25.
    const midnight = localDate(year, month - 1, date + 1);
    const until = new Date(Math.max(from.getTime(), Math.min(midnight.getTime(), end.getTime())));
    split.push({
      day,
      week: periodOf("weekly", day),
      startedAt: from.toISOString(),
      endedAt: until.toISOString(),
    });
    from = until;
  } while (from.getTime() < end.getTime());
  return split;
}
