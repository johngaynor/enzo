import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The name launchd knows the agent by. The template has it too. */
export const AGENT_LABEL = "local.enzo.server";

/** The settings that install takes from the shell and keeps in the agent file, in the file's order. */
export const KEPT_SETTINGS = [
  "ENZO_HOST",
  "ENZO_PORT",
  "ENZO_ALLOWED_HOSTS",
  "ENZO_BACKUP_DIR",
  "ENZO_LOG_LEVEL",
  "ENZO_ANTHROPIC_KEY_FILE",
  "ENZO_ANTHROPIC_MODEL",
  "ENZO_LOCAL_MODEL",
  "ENZO_LOCAL_MODEL_NAME",
  "ENZO_LOCAL_MODEL_URL",
  "ENZO_LOCAL_MODEL_KEY_FILE",
  "ENZO_WHISPER_BIN",
  "ENZO_WHISPER_MODEL",
] as const;

export type AgentFileOptions = {
  /** The home folder of whoever the agent runs for. */
  home: string;
  /** The checkout that the agent runs from. */
  repoDir: string;
  /** The full path of `node`. */
  nodePath: string;
  /** The ones of KEPT_SETTINGS that are set. The server uses its default for the others. */
  settings: Record<string, string>;
};

/** Where the agent's own files are, for a home folder. */
export function agentPaths(home: string) {
  const dataDir = join(home, ".enzo");
  return {
    dataDir,
    logFile: join(dataDir, "enzo.log"),
    agentFile: join(home, "Library", "LaunchAgents", `${AGENT_LABEL}.plist`),
  };
}

/** The text of the agent file: the template beside this file, filled in. */
export function agentFile({ home, repoDir, nodePath, settings }: AgentFileOptions): string {
  const { dataDir, logFile } = agentPaths(home);
  const values: Record<string, string> = {
    node: nodePath,
    serverDir: join(repoDir, "apps", "server"),
    dataDir,
    logFile,
  };
  const template = readFileSync(new URL("./enzo.plist", import.meta.url), "utf8");
  // A function, since a `$&` in a replacement text would not stay as it is.
  return template.replace(/\{\{(\w+)\}\}/g, (_, name: string) => {
    // Lines of the file and not a text in it, so each is escaped as it is made.
    if (name === "settings") return settingLines(settings);
    const value = values[name];
    if (value === undefined) {
      throw new Error(`The agent file's template has an unknown placeholder, ${name}.`);
    }
    return escapeXml(value);
  });
}

/** A key and its text for each setting, or nothing when there is none. */
function settingLines(settings: Record<string, string>): string {
  return KEPT_SETTINGS.map((name) => {
    const value = settings[name];
    if (value === undefined) return "";
    return `\n    <key>${name}</key>\n    <string>${escapeXml(value)}</string>`;
  }).join("");
}

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
