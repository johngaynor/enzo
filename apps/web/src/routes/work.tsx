import { dayOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { workSessionQueries } from "../api/workSessions.ts";
import { WorkScreen } from "../screens/WorkScreen.tsx";
import { pastWeeks } from "../workTime.ts";

export const Route = createFileRoute("/work")({
  staticData: { navigationItem: "work" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    const today = dayOf(now());
    // The screen shows without the weeks, so nothing waits for them.
    for (const day of [today, ...pastWeeks(today).map(({ firstDay }) => firstDay)]) {
      void queryClient.query({ ...workSessionQueries.week(day), staleTime: "static" }).catch(noop);
    }
    await queryClient.query({ ...workSessionQueries.day(today), staleTime: "static" });
  },
  component: WorkScreen,
});
