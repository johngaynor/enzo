import { dayOf, periodOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { settingQueries } from "../api/settings.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { stressRatingQueries } from "../api/stressRatings.ts";
import { taskQueries } from "../api/tasks.ts";
import { workSessionQueries } from "../api/workSessions.ts";
import { TodayScreen } from "../screens/TodayScreen.tsx";

export const Route = createFileRoute("/")({
  staticData: { navigationItem: "today" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    const today = dayOf(now());
    const week = snapshotQueries.period(periodOf("weekly", today));
    // The screen shows without the goals and the week, so nothing waits for them.
    void queryClient.query({ ...goalQueries.list(), staleTime: "static" }).catch(noop);
    void queryClient.query({ ...week, staleTime: "static" }).catch(noop);
    await Promise.all([
      queryClient.query({ ...taskQueries.day(today), staleTime: "static" }),
      queryClient.query({ ...taskQueries.unplanned(), staleTime: "static" }),
      queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
      queryClient.query({ ...settingQueries.list(), staleTime: "static" }),
      // The screen shows without the clock and the check-ins too, but their rows would push the page down if they came later.
      queryClient.query({ ...workSessionQueries.day(today), staleTime: "static" }).catch(noop),
      queryClient.query({ ...stressRatingQueries.day(today), staleTime: "static" }).catch(noop),
    ]);
  },
  component: TodayScreen,
});
