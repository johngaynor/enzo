import { z } from "zod";
import { DaySchema, IdSchema, MomentSchema } from "./api.ts";

/**
 * Something that can add to stress or relieve it, such as sleep. A removed one is
 * off the list for new ratings, and stays on those that named it.
 */
export const StressContributorSchema = z.object({
  id: IdSchema,
  name: z.string(),
  /** When it was removed. `null` for one that is on the list. */
  removedAt: MomentSchema.nullable(),
});
export type StressContributor = z.infer<typeof StressContributorSchema>;

/** A contributor as the API gives it, in the list and on a rating. */
export const NamedContributorSchema = StressContributorSchema.pick({ id: true, name: true });
export type NamedContributor = z.infer<typeof NamedContributorSchema>;

/**
 * What is sent to add a contributor or to rename one. Two can't share a name,
 * whatever the case of the letters, and the server answers 409 with the code
 * `name_taken`. Adding the name of a removed one puts that same one back.
 */
export const SaveStressContributorSchema = z.object({
  name: z.string().trim().min(1, "A name can't be empty"),
});
export type SaveStressContributor = z.infer<typeof SaveStressContributorSchema>;

/** How stressful a moment was, from 1, the lowest, to 5. */
export const StressRatingSchema = z.object({
  id: IdSchema,
  // The database checks these limits too, in apps/server/src/db/schema.ts.
  level: z.number().int().min(1).max(5),
  ratedAt: MomentSchema,
  note: z.string().nullable(),
});
export type StressRating = z.infer<typeof StressRatingSchema>;

/** That a rating named a contributor, and on which side. */
export const StressRatingContributorSchema = z.object({
  id: IdSchema,
  ratingId: IdSchema,
  contributorId: IdSchema,
  // The database lists these too, in apps/server/src/db/schema.ts.
  side: z.enum(["adding", "relieving"]),
});
export type StressRatingContributor = z.infer<typeof StressRatingContributorSchema>;

/** A rating as the API gives it, with what added to the stress and what relieved it. */
export const StressRatingWithContributorsSchema = StressRatingSchema.extend({
  adding: z.array(NamedContributorSchema),
  relieving: z.array(NamedContributorSchema),
});
export type StressRatingWithContributors = z.infer<typeof StressRatingWithContributorsSchema>;

/** What a person is told when a contributor is on both sides of one rating. */
export const CONTRIBUTOR_ON_BOTH_SIDES = "A contributor can't be on both sides of a rating";

/** The ids of the contributors on one side of a rating that is sent in. */
const SideInputSchema = z
  .array(IdSchema)
  .refine((ids) => new Set(ids).size === ids.length, "A contributor can be on a side only once");

/** With only one of the two sides, there is nothing to compare. */
export function isOnOneSideOnly(sides: {
  adding?: number[] | undefined;
  relieving?: number[] | undefined;
}): boolean {
  const adding = new Set(sides.adding);
  return !sides.relieving?.some((id) => adding.has(id));
}

// Each schema gets an object of its own, since Zod empties the message of the one it is given.
const onBothSidesIssue = () => ({ path: ["relieving"], message: CONTRIBUTOR_ON_BOTH_SIDES });

/**
 * What is sent to save a stress rating. The server sets its time. The spaces
 * around a note are dropped, and one with nothing left is `null`. A side that is
 * left out is empty.
 */
export const NewStressRatingSchema = z
  .object({
    level: StressRatingSchema.shape.level,
    note: z
      .string()
      .trim()
      .nullish()
      .transform((note) => note || null),
    adding: SideInputSchema.default([]),
    relieving: SideInputSchema.default([]),
  })
  .refine(isOnOneSideOnly, onBothSidesIssue());
export type NewStressRating = z.infer<typeof NewStressRatingSchema>;

/**
 * What is sent to edit a stress rating. A field that is left out stays as it is,
 * and a note of `null`, or with only spaces, takes the note away. A side that is
 * sent replaces the saved one. Its time can't be changed. An edit of only one side
 * can't be checked against the other here. The server checks it against the saved
 * one, and answers 409 with the code `contributor_on_both_sides` if the two clash.
 */
export const EditStressRatingSchema = z
  .object({
    level: StressRatingSchema.shape.level.optional(),
    // Not the note of NewStressRatingSchema, which makes one that is left out `null`.
    note: z
      .string()
      .trim()
      .transform((note) => note || null)
      .nullable()
      .optional(),
    adding: SideInputSchema.optional(),
    relieving: SideInputSchema.optional(),
  })
  .refine(isOnOneSideOnly, onBothSidesIssue());
export type EditStressRating = z.infer<typeof EditStressRatingSchema>;

const CountSchema = z.number().int().nonnegative();

/** What GET /api/stress-ratings/week/:day answers: how stressful a week was. */
export const StressWeekSchema = z.object({
  /** The Monday of the week. */
  firstDay: DaySchema,
  /** The Sunday of the week. */
  lastDay: DaySchema,
  /** How many ratings were made in the week. */
  count: CountSchema,
  /** The lowest level among them. `null` when there are none, and so is the highest. */
  lowest: StressRatingSchema.shape.level.nullable(),
  highest: StressRatingSchema.shape.level.nullable(),
  /** Each contributor that a rating of the week named, with how many named it on each side. */
  contributors: z.array(
    NamedContributorSchema.extend({ adding: CountSchema, relieving: CountSchema }),
  ),
});
export type StressWeek = z.infer<typeof StressWeekSchema>;

/** How many ratings there are, with the lowest and the highest level, which are `null` for none. */
export function stressRange(
  ratings: readonly Pick<StressRating, "level">[],
): Pick<StressWeek, "count" | "lowest" | "highest"> {
  if (ratings.length === 0) {
    return { count: 0, lowest: null, highest: null };
  }
  const levels = ratings.map((rating) => rating.level);
  return { count: levels.length, lowest: Math.min(...levels), highest: Math.max(...levels) };
}

/** How many ratings named each contributor on each side, by the contributor's id. */
export function countContributors(
  ratings: readonly Pick<StressRatingWithContributors, "adding" | "relieving">[],
): StressWeek["contributors"] {
  const counts = new Map<number, StressWeek["contributors"][number]>();
  for (const rating of ratings) {
    for (const side of ["adding", "relieving"] as const) {
      for (const { id, name } of rating[side]) {
        const count = counts.get(id) ?? { id, name, adding: 0, relieving: 0 };
        count[side] += 1;
        counts.set(id, count);
      }
    }
  }
  return [...counts.values()].sort((a, b) => a.id - b.id);
}
