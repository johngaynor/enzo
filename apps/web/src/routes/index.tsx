import { dayOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { settingQueries } from "../api/settings.ts";
import { taskQueries } from "../api/tasks.ts";
import { TodayScreen } from "../screens/TodayScreen.tsx";

export const Route = createFileRoute("/")({
  staticData: { navigationItem: "today" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    // The screen shows without the goals, so nothing waits for them.
    void queryClient.query({ ...goalQueries.list(), staleTime: "static" }).catch(noop);
    await Promise.all([
      queryClient.query({ ...taskQueries.day(dayOf(now())), staleTime: "static" }),
      queryClient.query({ ...taskQueries.unplanned(), staleTime: "static" }),
      queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
      queryClient.query({ ...settingQueries.list(), staleTime: "static" }),
    ]);
  },
  component: TodayScreen,
});
