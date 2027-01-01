import { createFileRoute } from "@tanstack/react-router";
import { TimelineScreen } from "../screens/TimelineScreen.tsx";

export const Route = createFileRoute("/timeline")({
  staticData: { navigationItem: "timeline" },
  component: TimelineScreen,
});
