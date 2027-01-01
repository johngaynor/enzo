import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema } from "./api.ts";
import { type Day, dayOf, localDate, parts } from "./days.ts";
import { type Period, periodOf } from "./periods.ts";

/** A stretch of work, as times only. `endedAt` is `null` while the session runs. */
export const WorkSessionSchema = z
  .object({
    id: IdSchema,
    startedAt: MomentSchema,
    endedAt: MomentSchema.nullable(),
  })
  .refine(
    // Not compared as text: moments may differ in how many decimals they have.
    // A moment that isn't one has an issue of its own, and compares as false.
    ({ startedAt, endedAt }) => endedAt === null || !(Date.parse(endedAt) < Date.parse(startedAt)),
    { path: ["endedAt"], message: "A session can't end before it starts" },
  );
export type WorkSession = z.infer<typeof WorkSessionSchema>;

/** The hours to work each week from a day on, or `null` for no target from that day on. */
export const HoursTargetSchema = z.object({
  id: IdSchema,
  // The database checks these limits too, in apps/server/src/db/schema.ts. A week has 168 hours.
  hoursPerWeek: z.number().positive().max(168).nullable(),
  appliesFrom: DaySchema,
});
export type HoursTarget = z.infer<typeof HoursTargetSchema>;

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
