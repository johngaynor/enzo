import { IdSchema } from "@enzo/shared";
import { noop } from "@tanstack/react-query";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { goalQueries } from "../../api/goals.ts";
import { orNotFound } from "../../api/http.ts";
import { GoalScreen } from "../../screens/GoalScreen.tsx";

export const Route = createFileRoute("/goals/$goalId")({
  params: {
    parse: ({ goalId }) => {
      const id = IdSchema.safeParse(Number(goalId));
      if (!id.success) {
        throw notFound();
      }
      return { goalId: id.data };
    },
    stringify: ({ goalId }) => ({ goalId: String(goalId) }),
  },
  staticData: { navigationItem: "goals" },
  loader: async ({ context, params }) => {
    // No `staleTime: "static"`, which would open a deleted goal from the cache.
    await orNotFound(context.queryClient.query(goalQueries.detail(params.goalId)));
    // Only the dialogs need the other goals, so nothing waits for them.
    void context.queryClient.query({ ...goalQueries.list(), staleTime: "static" }).catch(noop);
  },
  component: GoalScreen,
});
