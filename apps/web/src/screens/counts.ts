import type { GoalProgress } from "@enzo/shared";

/** A count as a record's figure shows it. */
export const countOrDash = (count: number) => (count === 0 ? "–" : count);

/** A goal's progress as a table shows it, such as "2/5". */
export const progressOrDash = ({ finished, total }: GoalProgress) =>
  total === 0 ? "–" : `${finished}/${total}`;
