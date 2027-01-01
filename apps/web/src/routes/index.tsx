import { createFileRoute } from "@tanstack/react-router";
import { healthQueries } from "../api/health.ts";
import { TodayScreen } from "../screens/TodayScreen.tsx";

export const Route = createFileRoute("/")({
  loader: async ({ context }) => {
    await context.queryClient.query({ ...healthQueries.status(), staleTime: "static" });
  },
  component: TodayScreen,
});
