import { HoursTargetSchema, type SetHoursTarget } from "@enzo/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { sendJson } from "./http.ts";
import { workSessionQueries } from "./workSessions.ts";

/**
 * Sets how many hours to work each week, or clears it with `null`, from the current
 * week on. The server gets such writes one at a time, in order. It stays pending until
 * the weeks on the screen are up to date. `workSessionQueries.week` gives the target.
 */
export function useSetHoursTarget() {
  const queryClient = useQueryClient();
  return useMutation({
    scope: { id: "hours-target" },
    mutationFn: (input: SetHoursTarget) =>
      sendJson("/api/hours-target", HoursTargetSchema, { method: "PUT", body: input }),
    onSuccess: ({ hoursPerWeek, appliesFrom }) => {
      // When the week can't be read again, it would otherwise still show the old target.
      queryClient.setQueryData(
        workSessionQueries.week(appliesFrom).queryKey,
        (week) => week && { ...week, hoursTarget: hoursPerWeek },
      );
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: workSessionQueries.all() }),
  });
}
