import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  type AgentOptions,
  type CheckOptions,
  type CommandResult,
  checkAgent,
  type InstallOptions,
  installAgent,
  removeAgent,
} from "./agent.ts";
import { agentFile } from "./agentFile.ts";
import { parsePlist } from "./parsePlist.ts";

const OK: CommandResult = { code: 0, output: "" };
const NOT_FOUND: CommandResult = { code: 113, output: "Could not find service\n" };
const FAILED: CommandResult = { code: 5, output: "It failed: 5: Made-up error\nTry again.\n" };
const SILENT: CommandResult = { code: 5, output: "" };
/** What a bootout ends with when the agent is still on its way out. */
const STOPPING: CommandResult = { code: 36, output: "Operation now in progress\n" };
const FAILED_SAID = "It failed: 5: Made-up error Try again.";

const nodePath = join("/", "made-up", "bin", "node");

let home: string;
let repoDir: string;
/**
 * Where launchd and the README say things are. Written out here and not taken from
 * `agentPaths`, since macOS starts nothing at login from any other folder.
 */
let paths: { dataDir: string; logFile: string; agentFile: string };

/** An empty home folder, and a checkout with the web app built. */
function startAfresh() {
  const root = mkdtempSync(join(tmpdir(), "enzo-agent-"));
  home = join(root, "Sam & Alex");
  repoDir = join(root, "enzo");
  paths = {
    dataDir: join(home, ".enzo"),
    logFile: join(home, ".enzo", "enzo.log"),
    agentFile: join(home, "Library", "LaunchAgents", "local.enzo.server.plist"),
  };
  mkdirSync(home);
  mkdirSync(join(repoDir, "apps", "web", "dist"), { recursive: true });
  writeFileSync(join(repoDir, "apps", "web", "dist", "index.html"), "<!doctype html>");
}

beforeEach(startAfresh);

/** What an install with another node left. */
const oldFile = () =>
  agentFile({ home, repoDir, nodePath: join("/", "made-up", "old", "node"), settings: {} });

function writeFile(text: string) {
  mkdirSync(dirname(paths.agentFile), { recursive: true });
  writeFileSync(paths.agentFile, text);
}

const writeOldFile = () => writeFile(oldFile());

/** What the agent file holds, or undefined when there is none. */
function fileNow(): string | undefined {
  return existsSync(paths.agentFile) ? readFileSync(paths.agentFile, "utf8") : undefined;
}

/** The settings that the agent file gives the server, read as macOS reads them. */
function settingsNow(): unknown {
  const file = parsePlist(fileNow() ?? "") as { EnvironmentVariables: unknown };
  return file.EnvironmentVariables;
}

const newFile = () => agentFile({ home, repoDir, nodePath, settings: {} });

const PRINT = "print gui/501/local.enzo.server";
const BOOTOUT = "bootout gui/501/local.enzo.server";
const bootstrap = () => `bootstrap gui/501 ${paths.agentFile}`;

type LaunchdSetup = {
  loaded?: boolean;
  /** How many more times `print` finds the agent after a bootout. */
  lingers?: number;
  bootout?: CommandResult;
  bootstrap?: CommandResult;
};

/** A made-up launchd that knows one agent, and notes each call in `calls`. */
function fakeLaunchd(setup: LaunchdSetup, calls: string[]) {
  let loaded = setup.loaded ?? false;
  let lingers = Number.POSITIVE_INFINITY;
  return async (args: string[]): Promise<CommandResult> => {
    calls.push(args.join(" "));
    if (args[0] === "print") {
      if (loaded && lingers-- <= 0) loaded = false;
      return loaded ? OK : NOT_FOUND;
    }
    if (args[0] === "bootout") {
      const result = setup.bootout ?? OK;
      if (result === OK || result === STOPPING) lingers = setup.lingers ?? 0;
      return result;
    }
    const result = setup.bootstrap ?? OK;
    if (result.code === 0) loaded = true;
    return result;
  };
}

/** Answers only the one call that reads the agent file as JSON, from the real file. */
async function fakePlutil(args: string[]): Promise<CommandResult> {
  expect(args).toEqual(["-convert", "json", "-o", "-", paths.agentFile]);
  const text = readFileSync(paths.agentFile, "utf8");
  try {
    return { code: 0, output: JSON.stringify(parsePlist(text)) };
  } catch {
    return { code: 1, output: "Made-up error: not a property list\n" };
  }
}

/** Everything remove takes, all made up. `sleep` moves the clock on and waits for nothing. */
function agentOptions(setup: LaunchdSetup, calls: string[]): AgentOptions {
  let time = Date.UTC(2027, 2, 10, 9);
  return {
    home,
    uid: 501,
    platform: "darwin",
    launchctl: fakeLaunchd(setup, calls),
    now: () => new Date(time),
    sleep: async (ms) => {
      time += ms;
    },
  };
}

/** The same for install. */
function installOptions(setup: LaunchdSetup, calls: string[]): InstallOptions {
  return {
    ...agentOptions(setup, calls),
    repoDir,
    nodePath,
    env: {},
    plutil: fakePlutil,
    isPortTaken: async () => false,
    fetch: async () => ({ status: 200 }),
  };
}

describe("installAgent", () => {
  it("writes the file, starts the agent and waits until Enzo answers", async () => {
    const calls: string[] = [];
    const options = installOptions({}, calls);
    const asked: string[] = [];
    let atStart: unknown;

    const result = await installAgent({
      ...options,
      launchctl: async (args) => {
        if (args[0] === "bootstrap") {
          atStart = { dataDir: existsSync(paths.dataDir), file: fileNow() };
        }
        return options.launchctl(args);
      },
      fetch: async (url) => {
        asked.push(url);
        if (asked.length === 1) throw new TypeError("fetch failed");
        return { status: asked.length === 2 ? 503 : 200 };
      },
    });

    expect(result).toEqual({
      code: 0,
      message: `Enzo is running at http://127.0.0.1:4317. Its log is ${join(home, ".enzo", "enzo.log")}.`,
    });
    expect(calls).toEqual([PRINT, bootstrap()]);
    expect(atStart).toEqual({ dataDir: true, file: newFile() });
    expect(asked).toEqual(Array(3).fill("http://127.0.0.1:4317/api/health"));
  });

  it("replaces a running agent once it is gone", async () => {
    // In each, the old agent itself may answer at the new address until it is gone.
    const cases: Array<{
      name: string;
      installed: Record<string, string>;
      env: Record<string, string>;
      address: { host: string; port: number };
    }> = [
      {
        name: "the default address",
        installed: {},
        env: {},
        address: { host: "127.0.0.1", port: 4317 },
      },
      {
        name: "the installed port",
        installed: { ENZO_PORT: "8080" },
        env: {},
        address: { host: "127.0.0.1", port: 8080 },
      },
      {
        name: "another name for this Mac",
        installed: {},
        env: { ENZO_HOST: "localhost" },
        address: { host: "localhost", port: 4317 },
      },
      {
        name: "a name that may lead to this Mac",
        installed: {},
        env: { ENZO_HOST: "enzo.localhost" },
        address: { host: "enzo.localhost", port: 4317 },
      },
      {
        name: "this Mac's IPv4 address written as an IPv6 one",
        installed: {},
        env: { ENZO_HOST: "::ffff:127.0.0.1" },
        address: { host: "::ffff:127.0.0.1", port: 4317 },
      },
      {
        name: "another spelling of the same address",
        installed: { ENZO_HOST: "fd7a:115c:a1e0:0:0:0:0:7" },
        env: { ENZO_HOST: "fd7a:115c:a1e0::7" },
        address: { host: "fd7a:115c:a1e0::7", port: 4317 },
      },
      {
        name: "an address that the installed name may lead to",
        installed: { ENZO_HOST: "studio.example-net.ts.net" },
        env: { ENZO_HOST: "100.64.0.7" },
        address: { host: "100.64.0.7", port: 4317 },
      },
    ];
    for (const { name, installed, env, address } of cases) {
      startAfresh();
      const oldNode = join("/", "made-up", "old");
      const old = agentFile({ home, repoDir, nodePath: oldNode, settings: installed });
      writeFile(old);
      const calls: string[] = [];
      const portChecks: unknown[] = [];

      const result = await installAgent({
        ...installOptions({ loaded: true, lingers: 3 }, calls),
        env,
        isPortTaken: async (host, port) => {
          portChecks.push({ host, port, calls: [...calls], file: fileNow() });
          return false;
        },
      });

      expect(result.code, name).toBe(0);
      const stopped = [PRINT, BOOTOUT, ...Array(4).fill(PRINT)];
      expect(portChecks, name).toEqual([{ ...address, calls: stopped, file: old }]);
      expect(calls, name).toEqual([...stopped, bootstrap()]);
      const settings = { ...installed, ...env };
      expect(fileNow(), name).toBe(agentFile({ home, repoDir, nodePath, settings }));
    }
  });

  it("puts the shell's settings in the file, and uses and prints their address", async () => {
    const cases: Array<{
      name: string;
      env: Record<string, string>;
      /** What the file has beside the data folder. */
      settings: Record<string, string>;
      port: [string, number];
      asks: string;
      prints: string;
    }> = [
      {
        name: "a host, a port and two names",
        env: {
          ENZO_HOST: " 100.64.0.7 ",
          ENZO_PORT: "8080",
          ENZO_ALLOWED_HOSTS: "Studio.Example-Net.ts.net, studio",
          ENZO_MADE_UP: "not a setting",
        },
        settings: {
          ENZO_HOST: "100.64.0.7",
          ENZO_PORT: "8080",
          ENZO_ALLOWED_HOSTS: "Studio.Example-Net.ts.net, studio",
        },
        port: ["100.64.0.7", 8080],
        asks: "http://100.64.0.7:8080",
        prints: "http://studio.example-net.ts.net:8080",
      },
      {
        name: "a host and no name",
        env: { ENZO_HOST: "100.64.0.7" },
        settings: { ENZO_HOST: "100.64.0.7" },
        port: ["100.64.0.7", 4317],
        asks: "http://100.64.0.7:4317",
        prints: "http://100.64.0.7:4317",
      },
      {
        name: "an IPv6 host and no name",
        env: { ENZO_HOST: "fd7a:115c:a1e0::7" },
        settings: { ENZO_HOST: "fd7a:115c:a1e0::7" },
        port: ["fd7a:115c:a1e0::7", 4317],
        asks: "http://[fd7a:115c:a1e0::7]:4317",
        prints: "http://[fd7a:115c:a1e0::7]:4317",
      },
      {
        name: "a name and no host",
        env: { ENZO_ALLOWED_HOSTS: "studio" },
        settings: { ENZO_ALLOWED_HOSTS: "studio" },
        port: ["127.0.0.1", 4317],
        asks: "http://127.0.0.1:4317",
        prints: "http://127.0.0.1:4317",
      },
      {
        name: "a data folder, which is ignored even when the server would refuse it",
        env: { ENZO_DATA_DIR: "made-up-data" },
        settings: {},
        port: ["127.0.0.1", 4317],
        asks: "http://127.0.0.1:4317",
        prints: "http://127.0.0.1:4317",
      },
    ];
    for (const { name, env, settings, port, asks, prints } of cases) {
      startAfresh();
      const checked: unknown[] = [];
      const asked: string[] = [];

      const result = await installAgent({
        ...installOptions({}, []),
        env,
        isPortTaken: async (...address) => {
          checked.push(address);
          return false;
        },
        fetch: async (url) => {
          asked.push(url);
          return { status: 200 };
        },
      });

      const message = `Enzo is running at ${prints}. Its log is ${paths.logFile}.`;
      expect(result, name).toEqual({ code: 0, message });
      expect(settingsNow(), name).toEqual({ ENZO_DATA_DIR: paths.dataDir, ...settings });
      expect(checked, name).toEqual([port]);
      expect(asked, name).toEqual([`${asks}/api/health`]);
    }
  });

  it("keeps the installed settings that the shell doesn't set, and drops one set to empty", async () => {
    const all = {
      ENZO_HOST: "100.64.0.7",
      ENZO_PORT: "8080",
      ENZO_ALLOWED_HOSTS: "studio.example-net.ts.net",
      ENZO_BACKUP_DIR: join("/", "made-up", "copies & more"),
      ENZO_LOG_LEVEL: "debug",
      ENZO_WHISPER_BIN: join("/", "made-up", "bin", "whisper-cli"),
      ENZO_WHISPER_MODEL: join("/", "made-up", "models", "model.bin"),
    };
    const { ENZO_HOST: _, ...withoutHost } = all;
    const installs: Array<[env: Record<string, string>, kept: Record<string, string>]> = [
      [all, all],
      [{}, all],
      [
        { ENZO_HOST: "", ENZO_PORT: "9090" },
        { ...withoutHost, ENZO_PORT: "9090" },
      ],
    ];
    for (const [index, [env, kept]] of installs.entries()) {
      const result = await installAgent({ ...installOptions({}, []), env });

      expect(result.code, `install ${index + 1}`).toBe(0);
      expect(settingsNow(), `install ${index + 1}`).toEqual({
        ENZO_DATA_DIR: paths.dataDir,
        ...kept,
      });
    }
  });

  it("changes nothing when it can't read the installed file, which may hold the phone's settings", async () => {
    writeFile("not an agent file");
    const calls: string[] = [];

    const result = await installAgent(installOptions({ loaded: true }, calls));

    expect(result).toEqual({
      code: 1,
      message: `${paths.agentFile} can't be read, so nothing was changed. Run just agent-remove, then just agent-install with the settings you want.`,
    });
    expect(calls).toEqual([]);
    expect(fileNow()).toBe("not an agent file");
  });

  it("says why when it can't, and leaves the right file", async () => {
    const stuck = [PRINT, BOOTOUT, ...Array(61).fill(PRINT)];
    const stillRunning =
      "The old agent is still running after 30 seconds, so nothing was replaced. Run just agent-install again, with the same settings.";
    const portTaken = (port: number) =>
      `Something else uses port ${port}. Stop it, then run just agent-install again, with the same settings.`;
    const noStart = "launchctl couldn't start Enzo. Run just agent-install again. It said:";
    const cases: Array<{
      name: string;
      launchd?: LaunchdSetup;
      options?: Partial<InstallOptions>;
      message: () => string;
      calls: () => string[];
      file: "untouched" | "new";
    }> = [
      {
        name: "not macOS",
        options: { platform: "linux" },
        message: () => "This works only on macOS.",
        calls: () => [],
        file: "untouched",
      },
      {
        name: "a setting that the server refuses",
        launchd: { loaded: true },
        options: { env: { ENZO_HOST: "0.0.0.0" } },
        message: () =>
          "Enzo can't start because a setting isn't valid. ENZO_HOST must not be every address. Enzo has no sign-in, so name the one private address to listen on.",
        calls: () => [],
        file: "untouched",
      },
      {
        name: "no built web app",
        options: { repoDir: join("/", "made-up", "not-built") },
        message: () => "Run just build first.",
        calls: () => [],
        file: "untouched",
      },
      {
        name: "the old agent never stops",
        launchd: { loaded: true, lingers: 1_000 },
        message: () => stillRunning,
        calls: () => stuck,
        file: "untouched",
      },
      {
        name: "the old agent can't be stopped",
        launchd: { loaded: true, bootout: FAILED },
        message: () => stillRunning,
        calls: () => stuck,
        file: "untouched",
      },
      {
        name: "something else has the port",
        options: { isPortTaken: async () => true },
        message: () => portTaken(4317),
        calls: () => [PRINT],
        file: "untouched",
      },
      {
        name: "something else has the new port, so the old agent keeps running",
        launchd: { loaded: true },
        options: {
          env: { ENZO_PORT: "8080" },
          isPortTaken: async (host, port) => host === "127.0.0.1" && port === 8080,
        },
        message: () => portTaken(8080),
        calls: () => [PRINT],
        file: "untouched",
      },
      {
        name: "something else has the port at the new host, so the old agent keeps running",
        launchd: { loaded: true },
        options: {
          env: { ENZO_HOST: "100.64.0.7" },
          isPortTaken: async (host, port) => host === "100.64.0.7" && port === 4317,
        },
        message: () => portTaken(4317),
        calls: () => [PRINT],
        file: "untouched",
      },
      {
        name: "launchctl can't start it",
        launchd: { bootstrap: FAILED },
        message: () => `${noStart} ${FAILED_SAID}`,
        calls: () => [PRINT, bootstrap()],
        file: "new",
      },
      {
        name: "launchctl can't start it and says nothing",
        launchd: { bootstrap: SILENT },
        message: () => `${noStart} nothing, and ended with code 5`,
        calls: () => [PRINT, bootstrap()],
        file: "new",
      },
      {
        name: "Enzo never answers",
        options: { fetch: async () => Promise.reject(new TypeError("fetch failed")) },
        message: () =>
          `Enzo is installed but didn't answer within 30 seconds. Look in ${paths.logFile}.`,
        calls: () => [PRINT, bootstrap()],
        file: "new",
      },
    ];
    for (const { name, launchd = {}, options, message, calls: expected, file } of cases) {
      for (const overOldFile of [false, true]) {
        startAfresh();
        if (overOldFile) writeOldFile();
        const before = fileNow();
        const calls: string[] = [];

        const result = await installAgent({ ...installOptions(launchd, calls), ...options });

        const label = `${name}, ${overOldFile ? "over an old file" : "with no file"}`;
        expect(result, label).toEqual({ code: 1, message: message() });
        expect(calls, label).toEqual(expected());
        expect(fileNow(), label).toBe(file === "new" ? newFile() : before);
      }
    }
  });
});

describe("removeAgent", () => {
  it("removes what is there and never touches the data", async () => {
    const notThere = "Enzo isn't installed.";
    const cantStop = "launchctl couldn't stop Enzo, so its agent file is still there. It said:";
    const cases: Array<{
      name: string;
      launchd: LaunchdSetup;
      file: boolean;
      platform?: string;
      code: 0 | 1;
      /** Left out when the agent is removed. */
      message?: string;
      calls: string[];
      fileStays?: boolean;
    }> = [
      {
        name: "the agent and its file",
        launchd: { loaded: true },
        file: true,
        code: 0,
        calls: [PRINT, BOOTOUT],
      },
      {
        name: "only the agent",
        launchd: { loaded: true },
        file: false,
        code: 0,
        calls: [PRINT, BOOTOUT],
      },
      { name: "only the file", launchd: {}, file: true, code: 0, calls: [PRINT] },
      { name: "neither", launchd: {}, file: false, code: 0, message: notThere, calls: [PRINT] },
      {
        name: "the agent can't be stopped",
        launchd: { loaded: true, bootout: FAILED },
        file: true,
        code: 1,
        message: `${cantStop} ${FAILED_SAID}`,
        calls: [PRINT, BOOTOUT],
        fileStays: true,
      },
      {
        name: "the agent takes a while to stop",
        launchd: { loaded: true, bootout: STOPPING, lingers: 2 },
        file: true,
        code: 0,
        calls: [PRINT, BOOTOUT, ...Array(3).fill(PRINT)],
      },
      {
        name: "the agent is never done stopping",
        launchd: { loaded: true, bootout: STOPPING, lingers: 1_000 },
        file: true,
        code: 1,
        message: `${cantStop} Operation now in progress`,
        calls: [PRINT, BOOTOUT, ...Array(61).fill(PRINT)],
        fileStays: true,
      },
      {
        name: "not macOS",
        launchd: { loaded: true },
        file: true,
        platform: "linux",
        code: 1,
        message: "This works only on macOS.",
        calls: [],
        fileStays: true,
      },
    ];
    for (const { name, launchd, file, platform = "darwin", code, message, ...then } of cases) {
      startAfresh();
      if (file) writeOldFile();
      const data = join(paths.dataDir, "enzo.db");
      mkdirSync(paths.dataDir, { recursive: true });
      writeFileSync(data, "made-up data");
      const calls: string[] = [];

      const result = await removeAgent({ ...agentOptions(launchd, calls), platform });

      const removed = `Enzo is removed. Its data is still in ${join(home, ".enzo")}.`;
      expect(result, name).toEqual({ code, message: message ?? removed });
      expect(calls, name).toEqual(then.calls);
      expect(fileNow(), name).toBe(then.fileStays ? oldFile() : undefined);
      expect(readFileSync(data, "utf8"), name).toBe("made-up data");
    }
  });
});

describe("checkAgent", () => {
  /** What `launchctl print` gives for an agent that runs, in short. */
  const RUNNING: CommandResult = {
    code: 0,
    output: "gui/501/local.enzo.server = {\n\tstate = running\n\n\tpid = 4242\n}\n",
  };
  /** The same for one that launchd knows and that doesn't run just now. */
  const WAITING: CommandResult = {
    code: 0,
    output: "gui/501/local.enzo.server = {\n\tstate = spawn scheduled\n\tlast exit code = 1\n}\n",
  };

  /** What `plutil` gives for an agent file with these variables. */
  function plist(EnvironmentVariables?: Record<string, unknown>): CommandResult {
    const output = JSON.stringify({ Label: "local.enzo.server", EnvironmentVariables });
    return { code: 0, output };
  }

  /** Everything check takes, all made up, for an Enzo that runs and answers. Notes each call. */
  function checkOptions(calls: string[]): CheckOptions {
    return {
      home,
      uid: 501,
      platform: "darwin",
      plutil: async (args) => {
        calls.push(`plutil ${args.join(" ")}`);
        return plist();
      },
      launchctl: async (args) => {
        calls.push(`launchctl ${args.join(" ")}`);
        return RUNNING;
      },
      fetch: async (url) => {
        calls.push(`fetch ${url}`);
        return { status: 200 };
      },
    };
  }

  /** Every file and folder in the home folder, with what each file holds. */
  function everythingAtHome() {
    return readdirSync(home, { recursive: true, withFileTypes: true })
      .map((entry) => {
        const path = join(entry.parentPath, entry.name);
        return [path, entry.isFile() ? readFileSync(path, "utf8") : "a folder"];
      })
      .sort();
  }

  const READ = () => `plutil -convert json -o - ${paths.agentFile}`;
  const ASK_LAUNCHD = `launchctl ${PRINT}`;

  it("gives the address that the installed file's settings make, and changes nothing", async () => {
    const cases: Array<{ variables?: Record<string, string>; address: string }> = [
      { address: "http://127.0.0.1:4317" },
      {
        variables: { ENZO_HOST: "100.64.0.7", ENZO_PORT: "8080" },
        address: "http://100.64.0.7:8080",
      },
      {
        variables: { ENZO_HOST: "fd7a:115c:a1e0::7" },
        address: "http://[fd7a:115c:a1e0::7]:4317",
      },
    ];
    for (const { variables, address } of cases) {
      startAfresh();
      writeOldFile();
      const before = everythingAtHome();
      const calls: string[] = [];
      const options = checkOptions(calls);

      const result = await checkAgent({
        ...options,
        plutil: async (args) => {
          await options.plutil(args);
          return plist(variables);
        },
      });

      expect(result, address).toEqual({
        code: 0,
        message: `Enzo is running at ${address}. Its log is ${paths.logFile}.`,
      });
      expect(calls, address).toEqual([READ(), ASK_LAUNCHD, `fetch ${address}/api/health`]);
      expect(everythingAtHome(), address).toEqual(before);
    }
  });

  it("says what is wrong, and changes nothing", async () => {
    const cantRead = () =>
      `Enzo is installed, but its agent file can't be read: ${paths.agentFile}. Run just agent-remove, then just agent-install with the settings you want.`;
    const notRunning = () => `Enzo is installed but isn't running. Look in ${paths.logFile}.`;
    const noAnswer = () =>
      `Enzo is running but doesn't answer at http://127.0.0.1:4317. Look in ${paths.logFile}.`;
    const askHealth = "fetch http://127.0.0.1:4317/api/health";
    const cases: Array<{
      name: string;
      platform?: string;
      file?: false;
      plutil?: CommandResult;
      print?: CommandResult;
      fetch?: () => Promise<{ status: number }>;
      message: () => string;
      calls: () => string[];
    }> = [
      {
        name: "not macOS",
        platform: "linux",
        message: () => "This works only on macOS.",
        calls: () => [],
      },
      {
        name: "no agent file, though the agent is still loaded",
        file: false,
        message: () => "Enzo isn't installed.",
        calls: () => [],
      },
      {
        name: "a file that plutil can't read",
        plutil: { code: 1, output: "" },
        message: cantRead,
        calls: () => [READ()],
      },
      {
        name: "no JSON from plutil",
        plutil: { code: 0, output: "made-up text" },
        message: cantRead,
        calls: () => [READ()],
      },
      {
        name: "a setting that isn't text",
        plutil: plist({ ENZO_PORT: 4317 }),
        message: cantRead,
        calls: () => [READ()],
      },
      {
        name: "a setting that the server refuses",
        plutil: plist({ ENZO_PORT: "seventy" }),
        message: () =>
          "Enzo can't start because a setting isn't valid. ENZO_PORT must be a whole number.",
        calls: () => [READ()],
      },
      {
        name: "launchd doesn't know the agent",
        print: NOT_FOUND,
        message: notRunning,
        calls: () => [READ(), ASK_LAUNCHD],
      },
      {
        name: "launchd knows the agent, and it has no process",
        print: WAITING,
        message: notRunning,
        calls: () => [READ(), ASK_LAUNCHD],
      },
      {
        name: "nothing listens",
        fetch: async () => Promise.reject(new TypeError("fetch failed")),
        message: noAnswer,
        calls: () => [READ(), ASK_LAUNCHD, askHealth],
      },
      {
        name: "the server answers with an error",
        fetch: async () => ({ status: 503 }),
        message: noAnswer,
        calls: () => [READ(), ASK_LAUNCHD, askHealth],
      },
    ];
    for (const { name, platform = "darwin", file, plutil, print, fetch, ...then } of cases) {
      startAfresh();
      if (file !== false) writeOldFile();
      const before = everythingAtHome();
      const calls: string[] = [];
      const options = checkOptions(calls);

      const result = await checkAgent({
        ...options,
        platform,
        plutil: async (args) => {
          const usual = await options.plutil(args);
          return plutil ?? usual;
        },
        launchctl: async (args) => {
          const usual = await options.launchctl(args);
          return print ?? usual;
        },
        fetch: async (url, init) => {
          const usual = await options.fetch(url, init);
          return fetch ? fetch() : usual;
        },
      });

      expect(result, name).toEqual({ code: 1, message: then.message() });
      expect(calls, name).toEqual(then.calls());
      expect(everythingAtHome(), name).toEqual(before);
    }
  });

  it("gives the server 3 seconds to answer", async () => {
    writeOldFile();
    const timeout = vi.spyOn(AbortSignal, "timeout").mockReturnValue(AbortSignal.abort());
    try {
      const result = await checkAgent({
        ...checkOptions([]),
        fetch: async (_url, { signal }) => {
          signal.throwIfAborted();
          return { status: 200 };
        },
      });

      expect(timeout.mock.calls).toEqual([[3_000]]);
      expect(result).toEqual({
        code: 1,
        message: `Enzo is running but doesn't answer at http://127.0.0.1:4317. Look in ${paths.logFile}.`,
      });
    } finally {
      timeout.mockRestore();
    }
  });
});
