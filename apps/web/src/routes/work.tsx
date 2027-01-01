import { dayOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { workSessionQueries } from "../api/workSessions.ts";
import { WorkScreen } from "../screens/WorkScreen.tsx";

export const Route = createFileRoute("/work")({
  staticData: { navigationItem: "work" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    const today = dayOf(now());
    // The screen shows without the week, so nothing waits for it.
    void queryClient.query({ ...workSessionQueries.week(today), staleTime: "static" }).catch(noop);
    await queryClient.query({ ...workSessionQueries.day(today), staleTime: "static" });
  },
  component: WorkScreen,
});
