import { LastBackupSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { lastBackupAt } from "../db/backup.ts";

export type BackupRouteOptions = {
  backupDir: string;
};

/** GET /api/backups: when the newest copy of the database was made. */
export const backupRoutes: FastifyPluginAsyncZod<BackupRouteOptions> = async (app, options) => {
  const { backupDir } = options;

  app.get("/", { schema: { response: { 200: LastBackupSchema } } }, async () => ({
    lastBackupAt: lastBackupAt(backupDir),
  }));
};
