import { dayBefore, dayOf } from "@enzo/shared";
import { createFileRoute } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { taskQueries } from "../api/tasks.ts";
import { YesterdayScreen } from "../screens/YesterdayScreen.tsx";

export const Route = createFileRoute("/yesterday")({
  staticData: { navigationItem: "today" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    await Promise.all([
      queryClient.query({ ...taskQueries.seenOn(dayBefore(dayOf(now()))), staleTime: "static" }),
      queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
    ]);
  },
  component: YesterdayScreen,
});
