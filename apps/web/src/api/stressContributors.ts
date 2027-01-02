import {
  type NamedContributor,
  NamedContributorSchema,
  type SaveStressContributor,
} from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";
import { refreshSnapshots } from "./snapshots.ts";
import { stressRatingQueries } from "./stressRatings.ts";

export const stressContributorQueries = {
  all: () => ["stress-contributors"] as const,
  /** What can add to stress or relieve it, without the removed ones. */
  list: () =>
    queryOptions({
      queryKey: [...stressContributorQueries.all(), "list"],
      queryFn: ({ signal }) =>
        getJson("/api/stress-contributors", z.array(NamedContributorSchema), signal),
    }),
};

/**
 * Adds a contributor, or puts back the removed one with that name. It stays pending until
 * the list is read again, also after a failure, since another device may have changed it.
 */
export function useAddStressContributor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SaveStressContributor) =>
      sendJson("/api/stress-contributors", NamedContributorSchema, {
        method: "POST",
        body: input,
      }),
    onSuccess: () => {
      // One that is put back takes the new spelling, also on the ratings that named it.
      void queryClient.invalidateQueries({ queryKey: stressRatingQueries.all() });
      void refreshSnapshots(queryClient);
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: stressContributorQueries.all() }),
  });
}

/**
 * Gives the contributor with this id another name. It stays pending until the list is read
 * again, also after a failure, since another device may have changed it. The ratings and the
 * snapshots show the name too, and nothing waits for those.
 */
export function useRenameStressContributor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: SaveStressContributor & { id: number }) =>
      sendJson(`/api/stress-contributors/${id}`, NamedContributorSchema, {
        method: "PATCH",
        body: { name },
      }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: stressRatingQueries.all() });
      void refreshSnapshots(queryClient);
      return queryClient.invalidateQueries({ queryKey: stressContributorQueries.all() });
    },
  });
}

/**
 * Takes a contributor off the list. The ratings that named it keep it, so they aren't read
 * again. It stays pending until the list is, also after a failure, since another device may
 * have removed it already.
 */
export function useRemoveStressContributor() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id }: NamedContributor) =>
      sendJson(`/api/stress-contributors/${id}`, z.void(), { method: "DELETE" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: stressContributorQueries.all() }),
  });
}
