import type { StressRating, StressWeek } from "@enzo/shared";

/** How many ratings there are, with the lowest and the highest level, which are `null` for none. */
export function stressRange(
  ratings: Pick<StressRating, "level">[],
): Pick<StressWeek, "count" | "lowest" | "highest"> {
  if (ratings.length === 0) {
    return { count: 0, lowest: null, highest: null };
  }
  const levels = ratings.map((rating) => rating.level);
  return { count: levels.length, lowest: Math.min(...levels), highest: Math.max(...levels) };
}
