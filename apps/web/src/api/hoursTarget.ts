import { HoursTargetSchema, type SetHoursTarget } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";
import { refreshSnapshots } from "./snapshots.ts";
import { workSessionQueries } from "./workSessions.ts";

export const hoursTargetQueries = {
  all: () => ["hours-targets"] as const,
  /** Every target that was saved, by the day it applies from, also a cleared one. */
  list: () =>
    queryOptions({
      queryKey: [...hoursTargetQueries.all(), "list"],
      queryFn: ({ signal }) => getJson("/api/hours-target", z.array(HoursTargetSchema), signal),
    }),
};

/**
 * Sets how many hours to work each week, or clears it with `null`, from the current
 * week on. The server gets such writes one at a time, in order. It stays pending until
 * the weeks and the targets on the screen are up to date. `workSessionQueries.week` gives
 * the target of a week.
 */
export function useSetHoursTarget() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: "hours-target" },
    mutationFn: (input: SetHoursTarget) =>
      sendJson("/api/hours-target", HoursTargetSchema, { method: "PUT", body: input }),
    onSuccess: (saved) => {
      const { hoursPerWeek, appliesFrom } = saved;
      // When these can't be read again, they would otherwise still show the old target.
      queryClient.setQueryData(
        workSessionQueries.week(appliesFrom).queryKey,
        (week) => week && { ...week, hoursTarget: hoursPerWeek },
      );
      // The saved one is the newest, since it applies from the current week.
      queryClient.setQueryData(
        hoursTargetQueries.list().queryKey,
        (targets) =>
          targets && [...targets.filter((target) => target.appliesFrom !== appliesFrom), saved],
      );
    },
    onSettled: () => {
      // The open week's snapshot has the target too, but the write doesn't wait for it.
      void refreshSnapshots(queryClient);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: workSessionQueries.all() }),
        queryClient.invalidateQueries({ queryKey: hoursTargetQueries.all() }),
      ]);
    },
  });
}
