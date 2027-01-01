import { DaySchema } from "@enzo/shared";
import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { firstTimelineDay } from "../days.ts";
import { TimelineScreen } from "../screens/TimelineScreen.tsx";

export const Route = createFileRoute("/timeline")({
  validateSearch: z.object({
    // A day in the quarter to show. Without one, it is the current quarter.
    period: DaySchema.refine((day) => day >= firstTimelineDay)
      .optional()
      .catch(undefined),
  }),
  staticData: { navigationItem: "timeline" },
  loader: async ({ context }) => {
    await Promise.all([
      context.queryClient.query({ ...goalQueries.list(), staleTime: "static" }),
      context.queryClient.query({ ...deliverableQueries.list(), staleTime: "static" }),
    ]);
  },
  component: TimelineScreen,
});
