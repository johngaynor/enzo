import { type ChildProcess, spawn } from "node:child_process";

/** How a program ended, and what it printed. The code is `null` when it was killed. */
export type ProgramResult = { code: number | null; stdout: string; stderr: string };

/**
 * Starts a program with its arguments, and kills it once the signal is aborted. It gives
 * the result only when the program is gone, also when it was killed, and rejects only
 * when the program can't be started.
 */
export type RunProgram = (
  file: string,
  args: string[],
  options: { signal: AbortSignal },
) => Promise<ProgramResult>;

/**
 * The real one, with no shell. It isn't `execFile`, which gives its result on an abort
 * before the program is gone.
 */
export const runProgram: RunProgram = (file, args, { signal }) =>
  new Promise((resolve, reject) => {
    // Typed as any child, since one that couldn't be started may have no outputs.
    const child: ChildProcess = spawn(file, args, { stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout?.setEncoding("utf8").on("data", (text: string) => {
      stdout += text;
    });
    child.stderr?.setEncoding("utf8").on("data", (text: string) => {
      stderr += text;
    });

    const kill = () => child.kill("SIGKILL");
    child.on("error", (error) => {
      // With a pid it did start, and `close` is still to come.
      if (child.pid === undefined) {
        signal.removeEventListener("abort", kill);
        reject(error);
      }
    });
    child.once("close", (code) => {
      signal.removeEventListener("abort", kill);
      resolve({ code, stdout, stderr });
    });
    if (signal.aborted) kill();
    else signal.addEventListener("abort", kill, { once: true });
  });
