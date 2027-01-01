import { createFileRoute } from "@tanstack/react-router";
import { goalQueries } from "../../api/goals.ts";
import { GoalsScreen } from "../../screens/GoalsScreen.tsx";

export const Route = createFileRoute("/goals/")({
  staticData: { navigationItem: "goals" },
  loader: async ({ context }) => {
    await context.queryClient.query({ ...goalQueries.list(), staleTime: "static" });
  },
  component: GoalsScreen,
});
