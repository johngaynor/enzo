import {
  DailySnapshotSchema,
  type Day,
  MonthlySnapshotSchema,
  type Period,
  QuarterlySnapshotSchema,
  WeeklySnapshotSchema,
} from "@enzo/shared";
import { type Query, type QueryClient, queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { getJson, HttpError, type Parser } from "./http.ts";
import { FRESH_FOR_MS } from "./queryClient.ts";

const PeriodSnapshotSchema = z.discriminatedUnion("kind", [
  WeeklySnapshotSchema,
  MonthlySnapshotSchema,
  QuarterlySnapshotSchema,
]);

/** A snapshot of any kind, or `null` for a period that has none. */
type MaybeSnapshot = { isFrozen: boolean } | null;

async function getSnapshot<T>(
  path: string,
  schema: Parser<T>,
  signal: AbortSignal,
): Promise<T | null> {
  try {
    return await getJson(`/api/snapshots/${path}`, schema, signal);
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      return null;
    }
    throw error;
  }
}

/** A frozen snapshot never changes, so it is never asked for again. */
const freshFor = (data: MaybeSnapshot | undefined) =>
  data?.isFrozen ? Number.POSITIVE_INFINITY : FRESH_FOR_MS;

export const snapshotQueries = {
  all: () => ["snapshots"] as const,
  /** How one day stood, or stands so far. `null` when there is no snapshot of it. */
  daily: (day: Day) =>
    queryOptions({
      queryKey: [...snapshotQueries.all(), "daily", day],
      queryFn: ({ signal }) => getSnapshot(`daily/${day}`, DailySnapshotSchema, signal),
      staleTime: (query) => freshFor(query.state.data),
    }),
  /** How a week, month or quarter stood, or stands so far. `null` when there is no snapshot of it. */
  period: ({ kind, firstDay }: Pick<Period, "kind" | "firstDay">) =>
    queryOptions({
      queryKey: [...snapshotQueries.all(), kind, firstDay],
      queryFn: ({ signal }) => getSnapshot(`${kind}/${firstDay}`, PeriodSnapshotSchema, signal),
      staleTime: (query) => freshFor(query.state.data),
      // By default the cache drops an answer that no screen has shown for 5 minutes.
      gcTime: Number.POSITIVE_INFINITY,
    }),
};

/** Reads the snapshots again after a write that they count, but for the frozen ones. */
export function refreshSnapshots(queryClient: QueryClient) {
  return queryClient.invalidateQueries({
    queryKey: snapshotQueries.all(),
    predicate: ({ state }: Query) => !(state.data as MaybeSnapshot | undefined)?.isFrozen,
  });
}
