import { execFile } from "node:child_process";
import { connect } from "node:net";
import { homedir } from "node:os";
import { isAbsolute } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  type AgentResult,
  type CommandResult,
  checkAgent,
  installAgent,
  removeAgent,
} from "./agent.ts";

// What `just agent-install`, `just agent-remove` and `just agent-check` run. Beside
// index.ts, seed/cli.ts and ai/askTests/cli.ts, this is the only file that reads the
// real computer and prints. No test runs it.

const PORT_ANSWERS_WITHIN_MS = 2_000;

function runCommand(
  file: string,
  args: string[],
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    execFile(file, args, (error, stdout, stderr) => {
      // A code that isn't a number means that the command itself didn't run to its end.
      if (error && typeof error.code !== "number") reject(error);
      else resolve({ code: Number(error?.code ?? 0), stdout, stderr });
    });
  });
}

async function launchctl(args: string[]): Promise<CommandResult> {
  const { code, stdout, stderr } = await runCommand("/bin/launchctl", args);
  return { code, output: stderr + stdout };
}

/** Gives standard output alone, so that nothing else gets into the JSON. */
async function plutil(args: string[]): Promise<CommandResult> {
  const { code, stdout } = await runCommand("/usr/bin/plutil", args);
  return { code, output: stdout };
}

/**
 * Whether anything answers on the port. Trying to listen on it instead would miss
 * a program that listens on every address, since macOS allows both at once.
 * An address that can't be reached, such as one of a private network that is off,
 * has nothing on it. The server then says in its log that it can't listen there.
 */
function isPortTaken(host: string, port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ host, port });
    const answer = (taken: boolean) => {
      socket.destroy();
      resolve(taken);
    };
    socket.setTimeout(PORT_ANSWERS_WITHIN_MS, () => answer(false));
    socket.once("connect", () => answer(true));
    socket.once("error", () => answer(false));
  });
}

async function run([command, nodePath = ""]: string[]): Promise<AgentResult> {
  const options = {
    home: homedir(),
    uid: process.getuid?.() ?? -1,
    platform: process.platform,
    launchctl,
    now: () => new Date(),
    sleep: (ms: number) => sleep(ms),
  };
  if (command === "remove") return removeAgent(options);
  if (command === "check") return checkAgent({ ...options, plutil, fetch });
  // Passed in, since process.execPath can be a folder that an upgrade of node deletes.
  if (command !== "install" || !isAbsolute(nodePath)) {
    return { code: 1, message: "Give install and the full path of node, or remove, or check." };
  }
  return installAgent({
    ...options,
    repoDir: fileURLToPath(new URL("../../../..", import.meta.url)),
    nodePath,
    env: process.env,
    plutil,
    isPortTaken,
    fetch,
  });
}

try {
  const { code, message } = await run(process.argv.slice(2));
  if (code === 0) console.log(message);
  else console.error(message);
  process.exitCode = code;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
