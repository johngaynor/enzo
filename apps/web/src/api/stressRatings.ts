import {
  type Day,
  type NewStressRating,
  periodOf,
  StressRatingWithContributorsSchema,
  StressWeekSchema,
} from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";
import { refreshSnapshots } from "./snapshots.ts";

export const stressRatingQueries = {
  all: () => ["stress-ratings"] as const,
  /** The ratings made on a day, newest first. */
  day: (day: Day) =>
    queryOptions({
      queryKey: [...stressRatingQueries.all(), "day", day],
      queryFn: ({ signal }) =>
        getJson(
          `/api/stress-ratings?day=${day}`,
          z.array(StressRatingWithContributorsSchema),
          signal,
        ),
    }),
  /** How many ratings were made in the week that holds a day, their levels, and what they named. */
  week: (day: Day) => {
    const { firstDay } = periodOf("weekly", day);
    return queryOptions({
      queryKey: [...stressRatingQueries.all(), "week", firstDay],
      queryFn: ({ signal }) =>
        getJson(`/api/stress-ratings/week/${firstDay}`, StressWeekSchema, signal),
    });
  },
};

/**
 * Saves a rating, which the server takes as made now. It stays pending until the
 * ratings and the weeks on the screen are up to date. The snapshots have the ratings too, but
 * nothing waits for those, since a slow one would hold the form off.
 */
export function useAddStressRating() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: Pick<NewStressRating, "level" | "note">) =>
      sendJson("/api/stress-ratings", StressRatingWithContributorsSchema, {
        method: "POST",
        body: input,
      }),
    onSettled: () => {
      void refreshSnapshots(queryClient);
      return queryClient.invalidateQueries({ queryKey: stressRatingQueries.all() });
    },
  });
}
