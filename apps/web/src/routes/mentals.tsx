import { dayOf } from "@enzo/shared";
import { createFileRoute } from "@tanstack/react-router";
import { stressRatingQueries } from "../api/stressRatings.ts";
import { MentalsScreen } from "../screens/MentalsScreen.tsx";

export const Route = createFileRoute("/mentals")({
  staticData: { navigationItem: "mentals" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    await queryClient.query({ ...stressRatingQueries.day(dayOf(now())), staleTime: "static" });
  },
  component: MentalsScreen,
});
