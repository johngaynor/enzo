import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { isIPv4 } from "node:net";
import { dirname, join } from "node:path";
import { z } from "zod";
import { type Config, readConfig } from "../config.ts";
import { LOCAL_HOSTS, normalizeHostName } from "../hostCheck.ts";
import { AGENT_LABEL, agentFile, agentPaths, KEPT_SETTINGS } from "./agentFile.ts";

/** The part of an agent file that install reads back. */
const InstalledFileSchema = z.object({
  EnvironmentVariables: z.record(z.string(), z.string()).default({}),
});

const ASK_EVERY_MS = 500;
const GIVE_UP_AFTER_MS = 30_000;
const ONE_REQUEST_MS = 2_000;

/** What a bootout ends with when the agent needs a while to stop: "Operation now in progress". */
const STILL_STOPPING = 36;

/** The macOS commands that these functions use. */
export type AgentCommand = "launchctl" | "plutil";

/** What a command ended with, and all that it printed. */
export type CommandResult = { code: number; output: string };

export type AgentOptions = {
  home: string;
  uid: number;
  platform: string;
  /** Runs a command. A code other than 0 is a result, not an error. */
  run: (command: AgentCommand, args: string[]) => Promise<CommandResult>;
  now: () => Date;
  sleep: (ms: number) => Promise<void>;
};

export type InstallOptions = AgentOptions & {
  /** The checkout that the agent runs from. */
  repoDir: string;
  /** The full path of `node`. */
  nodePath: string;
  /** The shell's environment. Only the ones of KEPT_SETTINGS are read from it. */
  env: Record<string, string | undefined>;
  isPortTaken: (host: string, port: number) => Promise<boolean>;
  fetch: (url: string, init: { signal: AbortSignal }) => Promise<{ status: number }>;
};

/** One line for John, and the code that the command ends with. */
export type AgentResult = { code: 0 | 1; message: string };

/** Writes the agent file and starts the agent, in place of one that runs already. */
export async function installAgent(options: InstallOptions): Promise<AgentResult> {
  const { home, uid, platform, repoDir, nodePath, run } = options;
  if (platform !== "darwin") return notMacOS();

  // All of this comes before anything is changed, the running agent included.
  const paths = agentPaths(home);
  const installed = await installedSettings(options);
  if (installed === null) {
    return failed(
      `${paths.agentFile} can't be read, so nothing was changed. Run just agent-remove, then just agent-install with the settings you want.`,
    );
  }
  const settings = chooseSettings(options.env, installed);
  let config: Config;
  try {
    config = readConfig({ ...settings, ENZO_DATA_DIR: paths.dataDir }, home);
  } catch (error) {
    return failed(error instanceof Error ? error.message : String(error));
  }
  if (!existsSync(join(repoDir, "apps", "web", "dist", "index.html"))) {
    return failed("Run just build first.");
  }

  if (await isLoaded(options)) {
    // The old agent has its own address until it is gone. Another one can be checked
    // now, so that one that is taken leaves the old agent running.
    const defaults = readConfig({}, home);
    const oldHost = installed.ENZO_HOST?.trim() || defaults.host;
    const oldPort = Number(installed.ENZO_PORT?.trim() || defaults.port);
    const isNewAddress = config.port !== oldPort || !mayBeSameHost(config.host, oldHost);
    if (isNewAddress && (await options.isPortTaken(config.host, config.port))) {
      return portTaken(config.port);
    }
    // Starting the new one before the old one is gone can fail. A bootout that
    // failed shows here too, as an agent that is still loaded.
    await run("launchctl", ["bootout", target(uid)]);
    if (!(await waitUntilGone(options))) {
      return failed(
        "The old agent is still running after 30 seconds, so nothing was replaced. Run just agent-install again, with the same settings.",
      );
    }
  }
  if (await options.isPortTaken(config.host, config.port)) return portTaken(config.port);

  // launchd opens the log in the data folder before the server could make it.
  mkdirSync(paths.dataDir, { recursive: true });
  mkdirSync(dirname(paths.agentFile), { recursive: true });
  writeFileSync(paths.agentFile, agentFile({ home, repoDir, nodePath, settings }));

  const started = await run("launchctl", ["bootstrap", `gui/${uid}`, paths.agentFile]);
  if (started.code !== 0) {
    return failed(
      `launchctl couldn't start Enzo. Run just agent-install again. It said: ${inOneLine(started)}`,
    );
  }
  // Asked at the address it listens on, since the Mac may not know the private name yet.
  const listensOn = normalizeHostName(config.host) ?? config.host;
  const healthUrl = `http://${listensOn}:${config.port}/api/health`;
  if (!(await waitUntil(() => answers(healthUrl, options), options))) {
    return failed(
      `Enzo is installed but didn't answer within 30 seconds. Look in ${paths.logFile}.`,
    );
  }
  // A private name leads to the private address, so it is no use when only this Mac can connect.
  const name = config.host === "127.0.0.1" ? listensOn : (config.extraHosts[0] ?? listensOn);
  return {
    code: 0,
    message: `Enzo is running at http://${name}:${config.port}. Its log is ${paths.logFile}.`,
  };
}

/** The settings in the installed agent file, none when there is no file, or null when it can't be read. */
async function installedSettings({
  home,
  run,
}: AgentOptions): Promise<Record<string, string> | null> {
  const file = agentPaths(home).agentFile;
  if (!existsSync(file)) return {};
  const { code, output } = await run("plutil", ["-convert", "json", "-o", "-", file]);
  if (code !== 0) return null;
  try {
    return InstalledFileSchema.parse(JSON.parse(output)).EnvironmentVariables;
  } catch {
    return null;
  }
}

/**
 * What the agent file is to hold: each setting from the shell, or else from the
 * installed file. One that the shell sets to empty goes back to its default.
 */
function chooseSettings(
  env: Record<string, string | undefined>,
  installed: Record<string, string>,
): Record<string, string> {
  const chosen: Record<string, string> = {};
  for (const name of KEPT_SETTINGS) {
    const value = (env[name] ?? installed[name])?.trim();
    if (value) chosen[name] = value;
  }
  return chosen;
}

/**
 * Whether a server that listens on one of these hosts may answer at the other.
 * So for two ways to say "this computer", and for any other name, since it may
 * lead to either address.
 */
function mayBeSameHost(one: string, other: string): boolean {
  const [first, second] = [plainHost(one), plainHost(other)];
  const isLocal = (host: string) => LOCAL_HOSTS.some((local) => local === host);
  if (first === second || (isLocal(first) && isLocal(second))) return true;
  const isKnown = (host: string) => isLocal(host) || isOneAddress(host);
  return !isKnown(first) || !isKnown(second);
}

/** A host as a URL has it, where an IPv6 address has brackets and only one spelling. */
function plainHost(host: string): string {
  const name = normalizeHostName(host) ?? host;
  const url = `http://${name}`;
  return URL.canParse(url) ? new URL(url).hostname : name;
}

/** Whether a host from `plainHost` is an address, and not a name or an IPv4 address in IPv6 form. */
function isOneAddress(host: string): boolean {
  return isIPv4(host) || (host.startsWith("[") && !host.startsWith("[::ffff:"));
}

/** Stops the agent and deletes its file, whichever of the two is there. Leaves the data. */
export async function removeAgent(options: AgentOptions): Promise<AgentResult> {
  const { home, uid, platform, run } = options;
  if (platform !== "darwin") return notMacOS();

  const paths = agentPaths(home);
  const loaded = await isLoaded(options);
  if (!loaded && !existsSync(paths.agentFile)) {
    return { code: 0, message: "Enzo isn't installed." };
  }
  if (loaded) {
    const stopped = await run("launchctl", ["bootout", target(uid)]);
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

function failed(message: string): AgentResult {
  return { code: 1, message };
}

function portTaken(port: number): AgentResult {
  return failed(
    `Something else uses port ${port}. Stop it, then run just agent-install again, with the same settings.`,
  );
}

function notMacOS(): AgentResult {
  return failed("This works only on macOS.");
}

function target(uid: number): string {
  return `gui/${uid}/${AGENT_LABEL}`;
}

async function isLoaded({ uid, run }: AgentOptions): Promise<boolean> {
  return (await run("launchctl", ["print", target(uid)])).code === 0;
}

function waitUntilGone(options: AgentOptions): Promise<boolean> {
  return waitUntil(async () => !(await isLoaded(options)), options);
}

async function answers(url: string, { fetch }: InstallOptions): Promise<boolean> {
  try {
    const signal = AbortSignal.timeout(ONE_REQUEST_MS);
    return (await fetch(url, { signal })).status === 200;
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
