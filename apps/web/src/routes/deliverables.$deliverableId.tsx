import { IdSchema } from "@enzo/shared";
import { createFileRoute, notFound } from "@tanstack/react-router";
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
  component: DeliverableScreen,
});
