import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { z } from "zod";
import { type Config, readConfig } from "../config.ts";
import { normalizeHostName } from "../hostCheck.ts";
import { AGENT_LABEL, agentFile, agentPaths } from "./agentFile.ts";

// The server's defaults. The agent sets neither ENZO_HOST nor ENZO_PORT.
const PORT = 4317;
const ADDRESS = `http://127.0.0.1:${PORT}`;

const ASK_EVERY_MS = 500;
const GIVE_UP_AFTER_MS = 30_000;
const ONE_REQUEST_MS = 2_000;
/** How long a check waits. It asks only once. */
const CHECK_REQUEST_MS = 3_000;

/** The part of an installed agent file that a check needs. launchd takes only text as values. */
const InstalledFileSchema = z.object({
  EnvironmentVariables: z.record(z.string(), z.string()).default({}),
});

/** What a bootout ends with when the agent needs a while to stop: "Operation now in progress". */
const STILL_STOPPING = 36;

/** What a command ended with, and what it printed. */
export type CommandResult = { code: number; output: string };

export type AgentOptions = {
  home: string;
  uid: number;
  platform: string;
  /** Runs `launchctl`. A code other than 0 is a result, not an error. */
  launchctl: (args: string[]) => Promise<CommandResult>;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
};

export type InstallOptions = AgentOptions & {
  /** The checkout that the agent runs from. */
  repoDir: string;
  /** The full path of `node`. */
  nodePath: string;
  isPortTaken: (port: number) => Promise<boolean>;
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<{ status: number }>;
};

export type CheckOptions = Pick<AgentOptions, "home" | "uid" | "platform" | "launchctl"> &
  Pick<InstallOptions, "fetch"> & {
    /** Runs `plutil`. A code other than 0 is a result, not an error. */
    plutil: (args: string[]) => Promise<CommandResult>;
  };

/** One line for John, and the code that the command ends with. */
export type AgentResult = { code: 0 | 1; message: string };

/** Writes the agent file and starts the agent, in place of one that runs already. */
export async function installAgent(options: InstallOptions): Promise<AgentResult> {
  const { home, uid, platform, repoDir, nodePath, launchctl } = options;
  if (platform !== "darwin") return notMacOS();
  if (!existsSync(join(repoDir, "apps", "web", "dist", "index.html"))) {
    return failed("Run just build first.");
  }

  if (await isLoaded(options)) {
    // Starting the new one before the old one is gone can fail. A bootout that
    // failed shows here too, as an agent that is still loaded.
    await launchctl(["bootout", target(uid)]);
    if (!(await waitUntilGone(options))) {
      return failed(
        "The old agent is still running after 30 seconds, so nothing was replaced. Run just agent-install again.",
      );
    }
  }
  if (await options.isPortTaken(PORT)) {
    return failed(`Something else uses port ${PORT}. Stop it, then run just agent-install again.`);
  }

  const paths = agentPaths(home);
  // launchd opens the log in the data folder before the server could make it.
  mkdirSync(paths.dataDir, { recursive: true });
  mkdirSync(dirname(paths.agentFile), { recursive: true });
  writeFileSync(paths.agentFile, agentFile({ home, repoDir, nodePath }));

  const started = await launchctl(["bootstrap", `gui/${uid}`, paths.agentFile]);
  if (started.code !== 0) {
    return failed(
      `launchctl couldn't start Enzo. Run just agent-install again. It said: ${inOneLine(started)}`,
    );
  }
  if (!(await waitUntil(() => answers(options.fetch, ADDRESS, ONE_REQUEST_MS), options))) {
    return failed(
      `Enzo is installed but didn't answer within 30 seconds. Look in ${paths.logFile}.`,
    );
  }
  return running(ADDRESS, paths.logFile);
}

/** Stops the agent and deletes its file, whichever of the two is there. Leaves the data. */
export async function removeAgent(options: AgentOptions): Promise<AgentResult> {
  const { home, uid, platform, launchctl } = options;
  if (platform !== "darwin") return notMacOS();

  const paths = agentPaths(home);
  const loaded = await isLoaded(options);
  if (!loaded && !existsSync(paths.agentFile)) {
    return { code: 0, message: "Enzo isn't installed." };
  }
  if (loaded) {
    const stopped = await launchctl(["bootout", target(uid)]);
    const gone =
      stopped.code === 0 || (stopped.code === STILL_STOPPING && (await waitUntilGone(options)));
    if (!gone) {
      return failed(
        `launchctl couldn't stop Enzo, so its agent file is still there. It said: ${inOneLine(stopped)}`,
      );
    }
  }
  rmSync(paths.agentFile, { force: true });
  return { code: 0, message: `Enzo is removed. Its data is still in ${paths.dataDir}.` };
}

/** Says whether Enzo is installed, running and answering. Changes nothing. */
export async function checkAgent(options: CheckOptions): Promise<AgentResult> {
  const { home, uid, platform, launchctl, fetch } = options;
  if (platform !== "darwin") return notMacOS();

  const paths = agentPaths(home);
  if (!existsSync(paths.agentFile)) return failed("Enzo isn't installed.");

  const variables = await readVariables(paths.agentFile, options);
  if (!variables) {
    return failed(
      `Enzo is installed, but its agent file can't be read: ${paths.agentFile}. Run just agent-install to replace it.`,
    );
  }
  let config: Config;
  try {
    config = readConfig(variables, home);
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }

  const printed = await launchctl(["print", target(uid)]);
  // launchd also knows an agent that has stopped. Only one that runs has a pid.
  if (printed.code !== 0 || !/^\s*pid = \d+$/m.test(printed.output)) {
    return failed(`Enzo is installed but isn't running. Look in ${paths.logFile}.`);
  }

  // Puts the brackets round an IPv6 address that a URL needs.
  const address = `http://${normalizeHostName(config.host)}:${config.port}`;
  if (!(await answers(fetch, address, CHECK_REQUEST_MS))) {
    return failed(`Enzo is running but doesn't answer at ${address}. Look in ${paths.logFile}.`);
  }
  return running(address, paths.logFile);
}

/** The settings in the agent file. Undefined when the file can't be read. */
async function readVariables(
  agentFile: string,
  { plutil }: CheckOptions,
): Promise<Record<string, string> | undefined> {
  // Without `-o -`, plutil would write the JSON over the file.
  const { code, output } = await plutil(["-convert", "json", "-o", "-", agentFile]);
  if (code !== 0) return undefined;
  try {
    return InstalledFileSchema.parse(JSON.parse(output)).EnvironmentVariables;
  } catch {
    return undefined;
  }
}

function running(address: string, logFile: string): AgentResult {
  return { code: 0, message: `Enzo is running at ${address}. Its log is ${logFile}.` };
}

function failed(message: string): AgentResult {
  return { code: 1, message };
}

function notMacOS(): AgentResult {
  return failed("This works only on macOS.");
}

function target(uid: number): string {
  return `gui/${uid}/${AGENT_LABEL}`;
}

async function isLoaded({ uid, launchctl }: AgentOptions): Promise<boolean> {
  return (await launchctl(["print", target(uid)])).code === 0;
}

function waitUntilGone(options: AgentOptions): Promise<boolean> {
  return waitUntil(async () => !(await isLoaded(options)), options);
}

async function answers(
  fetch: InstallOptions["fetch"],
  address: string,
  withinMs: number,
): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(withinMs);
    return (await fetch(`${address}/api/health`, { signal })).status === 200;
  } catch {
    // Nothing listens yet, or it took too long.
    return false;
  }
}

/** Asks again and again until the answer is yes. False when it took too long. */
async function waitUntil(
  check: () => Promise<boolean>,
  { now, sleep }: AgentOptions,
): Promise<boolean> {
  const giveUpAt = now().getTime() + GIVE_UP_AFTER_MS;
  while (!(await check())) {
    if (now().getTime() >= giveUpAt) return false;
    await sleep(ASK_EVERY_MS);
  }
  return true;
}

function inOneLine({ code, output }: CommandResult): string {
  return output.trim().replace(/[\r\n]+/g, " ") || `nothing, and ended with code ${code}`;
}
