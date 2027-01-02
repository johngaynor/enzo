import { DaySchema, dayOf, SnapshotSchema } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { settingQueries } from "../api/settings.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { firstTimelineDay, periodShown } from "../days.ts";
import { SnapshotsScreen } from "../screens/SnapshotsScreen.tsx";

export const Route = createFileRoute("/snapshots")({
  validateSearch: z.object({
    kind: SnapshotSchema.shape.kind.default("daily").catch("daily"),
    // Any day of the period to show, which is the day itself for a daily snapshot.
    // Without one, it is the current period.
    period: DaySchema.refine((day) => day >= firstTimelineDay)
      .optional()
      .catch(undefined),
  }),
  loaderDeps: ({ search }) => ({ kind: search.kind, period: search.period }),
  staticData: { navigationItem: "snapshots" },
  loader: async ({ context, deps }) => {
    const { queryClient, now } = context;
    const { kind, period } = deps;
    const today = dayOf(now());
    if (kind === "daily") {
      await queryClient.query({ ...snapshotQueries.daily(period ?? today), staleTime: "static" });
    } else {
      const shown = periodShown(kind, period, today);
      await Promise.all([
        queryClient.query({ ...snapshotQueries.period(shown), staleTime: "static" }),
        // They say whether a week or a month shows its hours, and a week its stress, which would
        // otherwise come or go later.
        kind !== "quarterly" &&
          queryClient.query({ ...settingQueries.list(), staleTime: "static" }).catch(noop),
      ]);
    }
  },
  component: SnapshotsScreen,
});
