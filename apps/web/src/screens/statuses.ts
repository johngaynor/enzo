import type { DeliverableState, GoalPace, GoalWithStatus } from "@enzo/shared";

/** What `@enzo/ui` calls each pace of a goal. */
export const paces = { on_pace: "on-pace", off_pace: "off-pace" } as const satisfies Record<
  GoalPace,
  string
>;

/** The status to show for a goal: its pace while it is active, and how it ended after that. */
export function statusOf({ status, pace }: Pick<GoalWithStatus, "status" | "pace">) {
  return status === "active" ? pace && paces[pace] : status;
}

/** What `@enzo/ui` calls each state of a deliverable. */
export const states = {
  upcoming: "upcoming",
  in_progress: "in-progress",
  overdue: "overdue",
  finished: "finished",
} as const satisfies Record<DeliverableState, string>;
