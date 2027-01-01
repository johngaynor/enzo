import { createFileRoute } from "@tanstack/react-router";
import { SnapshotsScreen } from "../screens/SnapshotsScreen.tsx";

export const Route = createFileRoute("/snapshots")({
  staticData: { navigationItem: "snapshots" },
  component: SnapshotsScreen,
});
