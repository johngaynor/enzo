import { type Day, WorkSessionSchema } from "@enzo/shared";
import { queryOptions, useMutation, useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, sendJson } from "./http.ts";

export const workSessionQueries = {
  all: () => ["work-sessions"] as const,
  /** The sessions that touch a day, each with its real start and end. */
  day: (day: Day) =>
    queryOptions({
      queryKey: [...workSessionQueries.all(), "day", day],
      queryFn: ({ signal }) =>
        getJson(`/api/work-sessions?day=${day}`, z.array(WorkSessionSchema), signal),
    }),
};

/**
 * Starts a session now. It stays pending until the sessions on the screen are up to
 * date, also when the server refuses, since another device may have been first.
 */
export function useClockIn() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      sendJson("/api/work-sessions/clock-in", WorkSessionSchema, { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: workSessionQueries.all() }),
  });
}

/** Ends the running session now. It stays pending as `useClockIn` does. */
export function useClockOut() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      sendJson("/api/work-sessions/clock-out", WorkSessionSchema, { method: "POST" }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: workSessionQueries.all() }),
  });
}
