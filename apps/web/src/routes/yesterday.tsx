import { dayBefore, dayOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { snapshotQueries } from "../api/snapshots.ts";
import { taskQueries } from "../api/tasks.ts";
import { YesterdayScreen } from "../screens/YesterdayScreen.tsx";

export const Route = createFileRoute("/yesterday")({
  staticData: { navigationItem: "today" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    const yesterday = dayBefore(dayOf(now()));
    // The screen shows without the counts, so nothing waits for them.
    void queryClient
      .query({ ...snapshotQueries.daily(yesterday), staleTime: "static" })
      .catch(noop);
    await Promise.all([
      queryClient.query({ ...taskQueries.seenOn(yesterday), staleTime: "static" }),
      queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
    ]);
  },
  component: YesterdayScreen,
});
