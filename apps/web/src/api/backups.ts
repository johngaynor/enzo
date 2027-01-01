import { LastBackupSchema } from "@enzo/shared";
import { queryOptions } from "@tanstack/react-query";
import { getJson } from "./http.ts";

export const backupQueries = {
  all: () => ["backups"] as const,
  /** When the newest backup was made. */
  last: () =>
    queryOptions({
      queryKey: [...backupQueries.all(), "last"],
      queryFn: ({ signal }) => getJson("/api/backups", LastBackupSchema, signal),
    }),
};
