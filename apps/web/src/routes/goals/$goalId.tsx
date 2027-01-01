import { IdSchema } from "@enzo/shared";
import { createFileRoute, notFound } from "@tanstack/react-router";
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
  component: GoalScreen,
});
