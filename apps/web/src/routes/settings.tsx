import { createFileRoute } from "@tanstack/react-router";
import { backupQueries } from "../api/backups.ts";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";

export const Route = createFileRoute("/settings")({
  staticData: { navigationItem: "settings" },
  loader: async ({ context }) => {
    await context.queryClient.query({ ...backupQueries.last(), staleTime: "static" });
  },
  component: SettingsScreen,
});
