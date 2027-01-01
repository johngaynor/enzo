import { createFileRoute } from "@tanstack/react-router";
import { settingQueries } from "../api/settings.ts";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";

export const Route = createFileRoute("/settings")({
  staticData: { navigationItem: "settings" },
  loader: async ({ context }) => {
    await context.queryClient.query({ ...settingQueries.list(), staleTime: "static" });
  },
  component: SettingsScreen,
});
