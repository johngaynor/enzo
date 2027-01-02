import { dayOf } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { stressRatingQueries } from "../api/stressRatings.ts";
import { MentalsScreen } from "../screens/MentalsScreen.tsx";
import { pastWeeks } from "../workTime.ts";

export const Route = createFileRoute("/mentals")({
  staticData: { navigationItem: "mentals" },
  loader: async ({ context }) => {
    const { queryClient, now } = context;
    const today = dayOf(now());
    // The screen shows without the weeks, so nothing waits for them.
    for (const day of [today, ...pastWeeks(today).map(({ firstDay }) => firstDay)]) {
      void queryClient.query({ ...stressRatingQueries.week(day), staleTime: "static" }).catch(noop);
    }
    await queryClient.query({ ...stressRatingQueries.day(today), staleTime: "static" });
  },
  component: MentalsScreen,
});
