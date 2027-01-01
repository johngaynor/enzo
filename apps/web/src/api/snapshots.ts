import { type DailySnapshot, DailySnapshotSchema, type Day } from "@enzo/shared";
import { type QueryClient, queryOptions } from "@tanstack/react-query";
import { getJson, HttpError } from "./http.ts";
import { FRESH_FOR_MS } from "./queryClient.ts";

async function getDaily(day: Day, signal: AbortSignal): Promise<DailySnapshot | null> {
  try {
    return await getJson(`/api/snapshots/daily/${day}`, DailySnapshotSchema, signal);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

export const snapshotQueries = {
  all: () => ["snapshots"] as const,
  /** How one day stood, or stands so far. `null` when there is no snapshot of it. */
  daily: (day: Day) =>
    queryOptions({
      queryKey: [...snapshotQueries.all(), "daily", day],
      queryFn: ({ signal }) => getDaily(day, signal),
      // A frozen day never changes, so it is never asked for again.
      staleTime: (query) => (query.state.data?.isFrozen ? Number.POSITIVE_INFINITY : FRESH_FOR_MS),
    }),
};

/** Reads the snapshots again after a write that they count, but for the frozen ones. */
export function refreshSnapshots(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: snapshotQueries.all(),
    predicate: ({ state }) => !(state.data as DailySnapshot | null | undefined)?.isFrozen,
  });
}
