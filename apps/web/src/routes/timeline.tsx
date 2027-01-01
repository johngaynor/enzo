import { createFileRoute } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { TimelineScreen } from "../screens/TimelineScreen.tsx";

export const Route = createFileRoute("/timeline")({
  staticData: { navigationItem: "timeline" },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({ ...goalQueries.list(), staleTime: "static" }),
      context.queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
    ]);
  },
  component: TimelineScreen,
});
