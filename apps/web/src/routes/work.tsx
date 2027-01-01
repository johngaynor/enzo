import { dayOf } from "@enzo/shared";
import { createFileRoute } from "@tanstack/react-router";
import { workSessionQueries } from "../api/workSessions.ts";
import { WorkScreen } from "../screens/WorkScreen.tsx";

export const Route = createFileRoute("/work")({
  staticData: { navigationItem: "work" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    await queryClient.query({
      ...workSessionQueries.day(dayOf(now())),
      staleTime: "static",
    });
  },
  component: WorkScreen,
});
