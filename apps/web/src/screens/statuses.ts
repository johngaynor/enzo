import type { DeliverableState, GoalPace } from "@enzo/shared";

/** What `@enzo/ui` calls each pace of a goal. */
export const paces = { on_pace: "on-pace", off_pace: "off-pace" } as const satisfies Record<
  GoalPace,
  string
>;

/** What `@enzo/ui` calls each state of a deliverable. */
export const states = {
  upcoming: "upcoming",
  in_progress: "in-progress",
  overdue: "overdue",
  finished: "finished",
} as const satisfies Record<DeliverableState, string>;
