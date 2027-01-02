import { type ChildProcess, spawn } from "node:child_process";
import { EventEmitter } from "node:events";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { runProgram } from "./runProgram.ts";

// The real `spawn`, but for the one test that says what it gives.
vi.mock("node:child_process", async (importOriginal) => {
  const real = await importOriginal<typeof import("node:child_process")>();
  return { ...real, spawn: vi.fn(real.spawn) };
});

// Node stands in for a program here. Nothing runs the real whisper.cpp.
const node = (script: string, ...args: string[]) => ["-e", script, ...args];
const neverAborted = () => new AbortController().signal;

describe("runProgram", () => {
  it("gives the code and both outputs, and passes the arguments as they are", async () => {
    const script =
      "process.stdout.write(process.argv[1]); process.stderr.write('made-up fault'); process.exitCode = 11;";
    const result = await runProgram(process.execPath, node(script, "$HOME; é"), {
      signal: neverAborted(),
    });

    expect(result).toEqual({ code: 11, stdout: "$HOME; é", stderr: "made-up fault" });
  });

  it("rejects for a program that isn't there", async () => {
    const file = join("/", "made-up", "whisper-cli");

    await expect(runProgram(file, [], { signal: neverAborted() })).rejects.toThrow("ENOENT");
  });

  it("rejects when the server has too many files open to start one", async () => {
    // What Node gives then: a child with no outputs, whose error comes a moment later.
    vi.mocked(spawn).mockImplementationOnce(() => {
      const child = new EventEmitter();
      process.nextTick(() => child.emit("error", new Error("spawn EMFILE")));
      return child as ChildProcess;
    });

    await expect(runProgram(process.execPath, [], { signal: neverAborted() })).rejects.toThrow(
      "EMFILE",
    );
  });

  it("kills a program that runs on, and is done only once it is gone", async () => {
    const folder = mkdtempSync(join(tmpdir(), "enzo-run-"));
    const pidFile = join(folder, "pid");
    const script =
      "require('node:fs').writeFileSync(process.argv[1], String(process.pid)); process.on('SIGTERM', () => {}); setInterval(() => {}, 1000);";
    const stop = new AbortController();
    const running = runProgram(process.execPath, node(script, pidFile), { signal: stop.signal });
    const readPid = () => (existsSync(pidFile) ? Number(readFileSync(pidFile, "utf8")) : 0);
    await vi.waitFor(() => expect(readPid()).toBeGreaterThan(0), { timeout: 10_000 });
    const pid = readPid();
    stop.abort();

    expect((await running).code).toBeNull();
    // Signal 0 only asks whether the process is there.
    expect(() => process.kill(pid, 0)).toThrow("ESRCH");
    rmSync(folder, { recursive: true });
  }, 30_000);

  it("kills a program whose signal was aborted before it started", async () => {
    const script = "setInterval(() => {}, 1000);";
    const result = await runProgram(process.execPath, node(script), {
      signal: AbortSignal.abort(),
    });

    expect(result.code).toBeNull();
  });
});
