import { join } from "node:path";
import { z } from "zod";
import { LOCAL_HOSTS } from "./hostCheck.ts";

const EnvSchema = z.object({
  ENZO_HOST: z.string().min(1).default("127.0.0.1"),
  ENZO_PORT: z.coerce.number().int().min(1).max(65535).default(4317),
  ENZO_DATA_DIR: z.string().min(1).optional(),
  ENZO_ALLOWED_HOSTS: z.string().default(""),
  ENZO_LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
});

export type Config = {
  /** The address to listen on. This computer only, unless ENZO_HOST says otherwise. */
  host: string;
  port: number;
  /** The database file. It lives in the data folder, outside the repo. */
  databasePath: string;
  /** The host names a request may be addressed to. */
  allowedHosts: string[];
  logLevel: string;
};

/**
 * Reads and checks the settings once, at start. Throws with a message that
 * names the bad setting. `home` is the folder the data folder defaults into.
 */
export function readConfig(env: Record<string, string | undefined>, home: string): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Enzo can't start because a setting isn't valid. ${problems}`);
  }
  const settings = parsed.data;
  const extraHosts = settings.ENZO_ALLOWED_HOSTS.split(",")
    .map((name) => name.trim().toLowerCase())
    .filter((name) => name !== "");

  return {
    host: settings.ENZO_HOST,
    port: settings.ENZO_PORT,
    databasePath: join(settings.ENZO_DATA_DIR ?? join(home, ".enzo"), "enzo.db"),
    allowedHosts: [...new Set([...LOCAL_HOSTS, settings.ENZO_HOST.toLowerCase(), ...extraHosts])],
    logLevel: settings.ENZO_LOG_LEVEL,
  };
}
