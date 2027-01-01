import { createFileRoute } from "@tanstack/react-router";
import { YesterdayScreen } from "../screens/YesterdayScreen.tsx";

export const Route = createFileRoute("/yesterday")({
  staticData: { navigationItem: "today" },
  component: YesterdayScreen,
});
