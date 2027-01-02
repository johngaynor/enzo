import {
  type Day,
  type EditStressRating,
  type NewStressRating,
  periodOf,
  StressRatingWithContributorsSchema,
  StressWeekSchema,
} from "@enzo/shared";
import { type QueryClient, queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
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
 * What is read again after a write of a rating. The write stays pending until the
 * ratings and the weeks on the screen are up to date. The snapshots have the ratings
 * too, but nothing waits for those, since a slow one would hold the form off. Nor for
 * the contributors, which are read again after a failure, since the server refuses one
 * that was removed on another device.
 */
function readAfterWrite(queryClient: QueryClient) {
  return {
    onError: () => {
      void queryClient.invalidateQueries({ queryKey: stressContributorQueries.all() });
    },
    onSettled: () => {
      void refreshSnapshots(queryClient);
      return queryClient.invalidateQueries({ queryKey: stressRatingQueries.all() });
    },
  };
}

/** Saves a rating, which the server takes as made now. It stays pending as `readAfterWrite` says. */
export function useAddStressRating() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewStressRating) =>
      sendJson("/api/stress-ratings", StressRatingWithContributorsSchema, {
        method: "POST",
        body: input,
      }),
    ...readAfterWrite(queryClient),
  });
}

/** Changes what is given of the rating with this id. Its time stays. It stays pending as `readAfterWrite` says. */
export function useEditStressRating() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...fields }: EditStressRating & { id: number }) =>
      sendJson(`/api/stress-ratings/${id}`, StressRatingWithContributorsSchema, {
        method: "PATCH",
        body: fields,
      }),
    ...readAfterWrite(queryClient),
  });
}

/** Deletes the rating with this id. It stays pending as `readAfterWrite` says. */
export function useDeleteStressRating() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      sendJson(`/api/stress-ratings/${id}`, z.void(), { method: "DELETE" }),
    ...readAfterWrite(queryClient),
  });
}
