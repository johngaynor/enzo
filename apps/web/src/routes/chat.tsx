import { createFileRoute } from "@tanstack/react-router";
import { ChatScreen } from "../screens/ChatScreen.tsx";

export const Route = createFileRoute("/chat")({
  staticData: { navigationItem: "chat" },
  component: ChatScreen,
});
