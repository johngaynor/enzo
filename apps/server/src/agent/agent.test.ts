import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import {
  type AgentOptions,
  type InstallOptions,
  installAgent,
  type LaunchctlResult,
  removeAgent,
} from "./agent.ts";
import { agentFile } from "./agentFile.ts";

const OK: LaunchctlResult = { code: 0, output: "" };
const NOT_FOUND: LaunchctlResult = { code: 113, output: "Could not find service\n" };
const FAILED: LaunchctlResult = { code: 5, output: "It failed: 5: Made-up error\nTry again.\n" };
const SILENT: LaunchctlResult = { code: 5, output: "" };
/** What a bootout ends with when the agent is still on its way out. */
const STOPPING: LaunchctlResult = { code: 36, output: "Operation now in progress\n" };
const FAILED_SAID = "It failed: 5: Made-up error Try again.";

const nodePath = join("/", "made-up", "bin", "node");
const OLD_FILE = "the old agent file";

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

function writeOldFile() {
  mkdirSync(dirname(paths.agentFile), { recursive: true });
  writeFileSync(paths.agentFile, OLD_FILE);
}

/** What the agent file holds, or undefined when there is none. */
function fileNow(): string | undefined {
  return existsSync(paths.agentFile) ? readFileSync(paths.agentFile, "utf8") : undefined;
}

const newFile = () => agentFile({ home, repoDir, nodePath });

const PRINT = "print gui/501/local.enzo.server";
const BOOTOUT = "bootout gui/501/local.enzo.server";
const bootstrap = () => `bootstrap gui/501 ${paths.agentFile}`;

type LaunchdSetup = {
  loaded?: boolean;
  /** How many more times `print` finds the agent after a bootout. */
  lingers?: number;
  bootout?: LaunchctlResult;
  bootstrap?: LaunchctlResult;
};

/** A made-up launchd that knows one agent, and notes each call in `calls`. */
function fakeLaunchd(setup: LaunchdSetup, calls: string[]) {
  let loaded = setup.loaded ?? false;
  let lingers = Number.POSITIVE_INFINITY;
  return async (args: string[]): Promise<LaunchctlResult> => {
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
    writeOldFile();
    const calls: string[] = [];
    let atPortCheck: unknown;

    const result = await installAgent({
      ...installOptions({ loaded: true, lingers: 3 }, calls),
      isPortTaken: async (port) => {
        atPortCheck = { port, calls: [...calls], file: fileNow() };
        return false;
      },
    });

    expect(result.code).toBe(0);
    const stopped = [PRINT, BOOTOUT, ...Array(4).fill(PRINT)];
    expect(atPortCheck).toEqual({ port: 4317, calls: stopped, file: OLD_FILE });
    expect(calls).toEqual([...stopped, bootstrap()]);
    expect(fileNow()).toBe(newFile());
  });

  it("says why when it can't, and leaves the right file", async () => {
    const stuck = [PRINT, BOOTOUT, ...Array(61).fill(PRINT)];
    const stillRunning =
      "The old agent is still running after 30 seconds, so nothing was replaced. Run just agent-install again.";
    const portTaken = "Something else uses port 4317. Stop it, then run just agent-install again.";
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
        message: () => portTaken,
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
      for (const before of [undefined, OLD_FILE]) {
        startAfresh();
        if (before) writeOldFile();
        const calls: string[] = [];

        const result = await installAgent({ ...installOptions(launchd, calls), ...options });

        const label = `${name}, ${before ? "over an old file" : "with no file"}`;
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
      expect(fileNow(), name).toBe(then.fileStays ? OLD_FILE : undefined);
      expect(readFileSync(data, "utf8"), name).toBe("made-up data");
    }
  });
});
