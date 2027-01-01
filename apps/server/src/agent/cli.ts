import { execFile } from "node:child_process";
import { connect } from "node:net";
import { homedir } from "node:os";
import { isAbsolute } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import {
  type AgentCommand,
  type AgentResult,
  type CommandResult,
  installAgent,
  removeAgent,
} from "./agent.ts";

// What `just agent-install` and `just agent-remove` run. Beside index.ts, this is
// the only file that reads the real computer and prints. No test runs it.

const PROGRAMS: Record<AgentCommand, string> = {
  launchctl: "/bin/launchctl",
  plutil: "/usr/bin/plutil",
};

const PORT_ANSWERS_WITHIN_MS = 2_000;

function runCommand(command: AgentCommand, args: string[]): Promise<CommandResult> {
  return new Promise((resolve, reject) => {
    execFile(PROGRAMS[command], args, (error, stdout, stderr) => {
      // A code that isn't a number means that the command itself didn't run to its end.
      if (error && typeof error.code !== "number") reject(error);
      else resolve({ code: Number(error?.code ?? 0), output: stderr + stdout });
    });
  });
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

async function main([command, nodePath = ""]: string[]): Promise<AgentResult> {
  const options = {
    home: homedir(),
    uid: process.getuid?.() ?? -1,
    platform: process.platform,
    run: runCommand,
    now: () => new Date(),
    sleep: (ms: number) => sleep(ms),
  };
  if (command === "remove") return removeAgent(options);
  // Passed in, since process.execPath can be a folder that an upgrade of node deletes.
  if (command !== "install" || !isAbsolute(nodePath)) {
    return { code: 1, message: "Give install and the full path of node, or remove." };
  }
  return installAgent({
    ...options,
    repoDir: fileURLToPath(new URL("../../../..", import.meta.url)),
    nodePath,
    env: process.env,
    isPortTaken,
    fetch,
  });
}

try {
  const { code, message } = await main(process.argv.slice(2));
  if (code === 0) console.log(message);
  else console.error(message);
  process.exitCode = code;
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
}
