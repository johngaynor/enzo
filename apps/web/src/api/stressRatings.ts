import { type Day, type NewStressRating, StressRatingWithContributorsSchema } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";
import { refreshSnapshots } from "./snapshots.ts";
import { stressContributorQueries } from "./stressContributors.ts";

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
};

/**
 * Saves a rating, which the server takes as made now. It stays pending until the
 * ratings on the screen are up to date. The snapshots have the ratings too, but
 * nothing waits for those, since a slow one would hold the form off. Nor for the
 * contributors, which are read again after a failure, since the server refuses one
 * that was removed on another device.
 */
export function useAddStressRating() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewStressRating) =>
      sendJson("/api/stress-ratings", StressRatingWithContributorsSchema, {
        method: "POST",
        body: input,
      }),
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: stressContributorQueries.all() });
    },
    onSettled: () => {
      void refreshSnapshots(queryClient);
      return queryClient.invalidateQueries({ queryKey: stressRatingQueries.all() });
    },
  });
}
