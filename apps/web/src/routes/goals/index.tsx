import { createFileRoute } from "@tanstack/react-router";
import { deliverableQueries } from "../../api/deliverables.ts";
import { goalQueries } from "../../api/goals.ts";
import { GoalsScreen } from "../../screens/GoalsScreen.tsx";

export const Route = createFileRoute("/goals/")({
  staticData: { navigationItem: "goals" },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({ ...goalQueries.list(), staleTime: "static" }),
      context.queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
    ]);
  },
  component: GoalsScreen,
});
