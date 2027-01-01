import { IdSchema } from "@enzo/shared";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { deliverableQueries } from "../api/deliverables.ts";
import { goalQueries } from "../api/goals.ts";
import { orNotFound } from "../api/http.ts";
import { taskQueries } from "../api/tasks.ts";
import { DeliverableScreen } from "../screens/DeliverableScreen.tsx";

export const Route = createFileRoute("/deliverables/$deliverableId")({
  params: {
    parse: ({ deliverableId }) => {
      const id = IdSchema.safeParse(Number(deliverableId));
      if (!id.success) {
        throw notFound();
      }
      return { deliverableId: id.data };
    },
    stringify: ({ deliverableId }) => ({ deliverableId: String(deliverableId) }),
  },
  // A deliverable is a part of a goal, and has no item of its own.
  staticData: { navigationItem: "goals" },
  loader: async ({ context, params }) => {
    const { queryClient } = context;
    // No `staleTime: "static"`, which would open a deleted deliverable from the cache.
    await Promise.all([
      orNotFound(queryClient.query(deliverableQueries.detail(params.deliverableId))),
      queryClient.query(taskQueries.deliverable(params.deliverableId)),
      queryClient.query(goalQueries.list()),
    ]);
  },
  component: DeliverableScreen,
});
