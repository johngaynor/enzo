import {
  type Day,
  type EditWorkSession,
  type NewWorkSession,
  periodOf,
  WorkSessionSchema,
  WorkWeekSchema,
} from "@enzo/shared";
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
  /** The time worked in the week that holds a day, and the hours target that applied to it. */
  week: (day: Day) => {
    const { firstDay } = periodOf("weekly", day);
    return queryOptions({
      queryKey: [...workSessionQueries.all(), "week", firstDay],
      queryFn: ({ signal }) =>
        getJson(`/api/work-sessions/week/${firstDay}`, WorkWeekSchema, signal),
    });
  },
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

/** Adds a finished session by hand. It stays pending as `useClockIn` does. */
export function useAddWorkSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewWorkSession) =>
      sendJson("/api/work-sessions", WorkSessionSchema, { method: "POST", body: input }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: workSessionQueries.all() }),
  });
}

/** Changes the times that are given of the session with this id. It stays pending as `useClockIn` does. */
export function useEditWorkSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...times }: EditWorkSession & { id: number }) =>
      sendJson(`/api/work-sessions/${id}`, WorkSessionSchema, { method: "PATCH", body: times }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: workSessionQueries.all() }),
  });
}

/** Deletes the session with this id, finished or running. It stays pending as `useClockIn` does. */
export function useDeleteWorkSession() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) =>
      sendJson(`/api/work-sessions/${id}`, z.void(), { method: "DELETE" }),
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
