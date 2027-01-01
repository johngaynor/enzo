import { DaySchema, dayOf, SnapshotSchema } from "@enzo/shared";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { snapshotQueries } from "../api/snapshots.ts";
import { SnapshotsScreen } from "../screens/SnapshotsScreen.tsx";

export const Route = createFileRoute("/snapshots")({
  validateSearch: z.object({
    kind: SnapshotSchema.shape.kind.default("daily").catch("daily"),
    // For a daily snapshot, the period is the day itself. Without one, it is the current day.
    period: DaySchema.optional().catch(undefined),
  }),
  loaderDeps: ({ search }) => ({ kind: search.kind, period: search.period }),
  staticData: { navigationItem: "snapshots" },
  loader: async ({ context, deps }) => {
    // The other kinds have nothing to show yet.
    if (deps.kind !== "daily") {
      return;
    }
    const { queryClient, now } = context;
    const day = deps.period ?? dayOf(now());
    await queryClient.query({ ...snapshotQueries.daily(day), staleTime: "static" });
  },
  component: SnapshotsScreen,
});
