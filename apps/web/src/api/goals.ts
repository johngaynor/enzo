import { GoalWithStatusSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { getJson } from "./http.ts";

export const goalQueries = {
  all: () => ["goals"] as const,
  /** Every goal, whatever its status, by target date. */
  list: () =>
    queryOptions({
      queryKey: [...goalQueries.all(), "list"],
      queryFn: ({ signal }) => getJson("/api/goals", z.array(GoalWithStatusSchema), signal),
    }),
};
