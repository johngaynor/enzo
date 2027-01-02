import { isAbsolute, join } from "node:path";
import { z } from "zod";
import type { ModelPrices } from "./domain/chatCost.ts";
import type { LocalModel } from "./domain/chatModel.ts";
import { LOCAL_HOSTS, normalizeHostName } from "./hostCheck.ts";

const EVERY_ADDRESS = ["0.0.0.0", "::", "[::]"];

/**
 * What Anthropic charges for each model, by its id. Settings says which models were called and
 * aren't here. A changed price also changes what this month's earlier calls are shown to cost.
 */
export const MODEL_PRICES: ModelPrices = {
  "claude-sonnet-5-6": { dollarsPerMillionIn: 2, dollarsPerMillionOut: 10 },
  "claude-opus-5-6": { dollarsPerMillionIn: 4, dollarsPerMillionOut: 20 },
  "claude-haiku-5-5": { dollarsPerMillionIn: 0.1, dollarsPerMillionOut: 0.5 },
};

/** Whether a text is an http or https URL whose host is this computer. */
function isOnThisComputer(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const { protocol, hostname } = new URL(text);
  const isHttp = protocol === "http:" || protocol === "https:";
  return isHttp && LOCAL_HOSTS.some((host) => host === hostname);
}

const EnvSchema = z.object({
  ENZO_HOST: z
    .string()
    .refine((host) => normalizeHostName(host) !== null, "must be one address or host name")
    .refine(
      (host) => !EVERY_ADDRESS.includes(host),
      "must not be every address. Enzo has no sign-in, so name the one private address to listen on",
    )
    .default("127.0.0.1"),
  ENZO_PORT: z
    .string()
    .regex(/^\d+$/, "must be a whole number")
    .transform(Number)
    .pipe(z.number().min(1).max(65535))
    .default(4317),
  ENZO_DATA_DIR: z
    .string()
    .refine(isAbsolute, "must be a full path, starting from the top folder")
    .optional(),
  ENZO_BACKUP_DIR: z
    .string()
    .refine(isAbsolute, "must be a full path, starting from the top folder")
    .optional(),
  ENZO_ALLOWED_HOSTS: z
    .string()
    .default("")
    .transform((list) =>
      list
        .split(",")
        .map((name) => name.trim())
        .filter((name) => name !== ""),
    )
    .refine(
      (names) => names.every((name) => normalizeHostName(name) !== null),
      "must be host names with commas between, with no port and no http://",
    ),
  ENZO_LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace"]).default("info"),
  ENZO_ANTHROPIC_KEY_FILE: z
    .string()
    .refine(isAbsolute, "must be a full path, starting from the top folder")
    .optional(),
  ENZO_ANTHROPIC_MODEL: z.string().default("claude-sonnet-5-6"),
  ENZO_LOCAL_MODEL: z.string().optional(),
  ENZO_LOCAL_MODEL_NAME: z.string().optional(),
  ENZO_LOCAL_MODEL_URL: z
    .string()
    .refine(
      isOnThisComputer,
      "must be an http or https address on this computer, whose host is 127.0.0.1, localhost or [::1]",
    )
    .transform((url) => new URL(url).origin)
    .default("http://127.0.0.1:8000"),
  ENZO_LOCAL_MODEL_KEY_FILE: z
    .string()
    .refine(isAbsolute, "must be a full path, starting from the top folder")
    .optional(),
  ENZO_WHISPER_BIN: z
    .string()
    .refine(isAbsolute, "must be a full path, starting from the top folder")
    .optional(),
  ENZO_WHISPER_MODEL: z
    .string()
    .refine(isAbsolute, "must be a full path, starting from the top folder")
    .optional(),
});

export type Config = {
  /** The address to listen on. This computer only, unless ENZO_HOST says otherwise. */
  host: string;
  port: number;
  /** The database file. It lives in the data folder, outside the repo. */
  databasePath: string;
  /** The folder for the nightly copies. In the data folder, unless ENZO_BACKUP_DIR names another. */
  backupDir: string;
  /** The host names a request may be addressed to. */
  allowedHosts: string[];
  /** The ones of them that ENZO_ALLOWED_HOSTS adds, in its order. */
  extraHosts: string[];
  logLevel: string;
  /** The file that holds Anthropic's key. It need not exist, and this is never the key itself. */
  anthropicKeyFile: string;
  /** The model of Anthropic's that answers the chat when there is a key, until John picks one in Settings. */
  anthropicModel: string;
  /** The model that oMLX serves on this Mac. Undefined when none is named. */
  localModel: LocalModel | undefined;
  /** whisper.cpp's `whisper-cli`. Undefined when it isn't set, and it need not exist. */
  whisperBin: string | undefined;
  /** The file of the model that whisper.cpp uses. Undefined when it isn't set, and it need not exist. */
  whisperModel: string | undefined;
};

/**
 * Reads and checks the settings once, at start. Throws with a message that
 * names the bad setting. A setting that is empty counts as not set.
 * `home` is the folder the data folder defaults into.
 */
export function readConfig(env: Record<string, string | undefined>, home: string): Config {
  const set = Object.fromEntries(
    Object.entries(env)
      .map(([name, value]) => [name, value?.trim()])
      .filter(([, value]) => value !== undefined && value !== ""),
  );
  const parsed = EnvSchema.safeParse(set);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((issue) => `${issue.path.join(".")} ${issue.message}`)
      .join("; ");
    throw new Error(`Enzo can't start because a setting isn't valid. ${problems}.`);
  }
  const settings = parsed.data;
  // Never null, since the schema refuses a name that isn't bare.
  const checkedName = (name: string) => normalizeHostName(name) as string;
  const extraHosts = settings.ENZO_ALLOWED_HOSTS.map(checkedName);
  const dataDir = settings.ENZO_DATA_DIR ?? join(home, ".enzo");

  return {
    host: settings.ENZO_HOST,
    port: settings.ENZO_PORT,
    databasePath: join(dataDir, "enzo.db"),
    backupDir: settings.ENZO_BACKUP_DIR ?? join(dataDir, "backups"),
    allowedHosts: [...new Set([...LOCAL_HOSTS, checkedName(settings.ENZO_HOST), ...extraHosts])],
    extraHosts,
    logLevel: settings.ENZO_LOG_LEVEL,
    anthropicKeyFile: settings.ENZO_ANTHROPIC_KEY_FILE ?? join(dataDir, "anthropic-key"),
    anthropicModel: settings.ENZO_ANTHROPIC_MODEL,
    localModel: settings.ENZO_LOCAL_MODEL
      ? {
          id: settings.ENZO_LOCAL_MODEL,
          name: settings.ENZO_LOCAL_MODEL_NAME ?? settings.ENZO_LOCAL_MODEL,
          address: settings.ENZO_LOCAL_MODEL_URL,
          keyFile: settings.ENZO_LOCAL_MODEL_KEY_FILE ?? join(dataDir, "local-model-key"),
        }
      : undefined,
    whisperBin: settings.ENZO_WHISPER_BIN,
    whisperModel: settings.ENZO_WHISPER_MODEL,
  };
}
