import { readFileSync } from "node:fs";
import { join } from "node:path";

/** The name launchd knows the agent by. The template has it too. */
export const AGENT_LABEL = "local.enzo.server";

export type AgentFileOptions = {
  /** The home folder of whoever the agent runs for. */
  home: string;
  /** The checkout that the agent runs from. */
  repoDir: string;
  /** The full path of `node`. */
  nodePath: string;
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
export function agentFile({ home, repoDir, nodePath }: AgentFileOptions): string {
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
    const value = values[name];
    if (value === undefined) {
      throw new Error(`The agent file's template has an unknown placeholder, ${name}.`);
    }
    return escapeXml(value);
  });
}

function escapeXml(text: string): string {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
