import { createFileRoute } from "@tanstack/react-router";
import { SettingsScreen } from "../screens/SettingsScreen.tsx";

export const Route = createFileRoute("/settings")({
  staticData: { navigationItem: "settings" },
  component: SettingsScreen,
});
