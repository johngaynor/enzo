import { createFileRoute } from "@tanstack/react-router";
import { backupQueries } from "../api/backups.ts";
import { settingQueries } from "../api/settings.ts";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";

export const Route = createFileRoute("/settings")({
  staticData: { navigationItem: "settings" },
  loader: async ({ context }) => {
    const { queryClient } = context;
    await Promise.all([
      queryClient.query({ ...settingQueries.list(), staleTime: "static" }),
      queryClient.query({ ...backupQueries.last(), staleTime: "static" }),
    ]);
  },
  component: SettingsScreen,
});
