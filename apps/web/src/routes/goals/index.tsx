import { createFileRoute } from "@tanstack/react-router";
import { GoalsScreen } from "../../screens/GoalsScreen.tsx";

export const Route = createFileRoute("/goals/")({
  staticData: { navigationItem: "goals" },
  component: GoalsScreen,
});
