import { DaySchema, dayOf } from "@enzo/shared";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { snapshotQueries } from "../api/snapshots.ts";
import { SnapshotsScreen } from "../screens/SnapshotsScreen.tsx";

export const Route = createFileRoute("/snapshots")({
  // For a daily snapshot, the period is the day itself. Without one, it is the current day.
  validateSearch: z.object({ period: DaySchema.optional().catch(undefined) }),
  loaderDeps: ({ search }) => ({ period: search.period }),
  staticData: { navigationItem: "snapshots" },
  loader: async ({ context, deps }) => {
    const { queryClient, now } = context;
    const day = deps.period ?? dayOf(now());
    await queryClient.query({ ...snapshotQueries.daily(day), staleTime: "static" });
  },
  component: SnapshotsScreen,
});
