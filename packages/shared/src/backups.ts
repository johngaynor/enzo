import { z } from "zod";
import { MomentSchema } from "./api.ts";

/** What GET /api/backups answers. `lastBackupAt` is null until there is a copy. */
export const LastBackupSchema = z.object({
  lastBackupAt: MomentSchema.nullable(),
});
export type LastBackup = z.infer<typeof LastBackupSchema>;
