import { NamedContributorSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
import { z } from "zod";
import { getJson } from "./http.ts";

export const stressContributorQueries = {
  all: () => ["stress-contributors"] as const,
  /** What can add to stress or relieve it, without the removed ones. */
  list: () =>
    queryOptions({
      queryKey: [...stressContributorQueries.all(), "list"],
      queryFn: ({ signal }) =>
        getJson("/api/stress-contributors", z.array(NamedContributorSchema), signal),
    }),
};
