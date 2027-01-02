import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ProgramResult, RunProgram } from "./runProgram.ts";
import { createTranscriber } from "./transcribe.ts";

const bin = join("/", "made-up", "whisper-cli");
const model = join("/", "made-up", "model.bin");
const wav = Buffer.from("RIFF----WAVE made-up sound");
const log = { error: () => {} };

const heard = (stdout: string): ProgramResult => ({ code: 0, stdout, stderr: "" });
const failed: ProgramResult = { code: 11, stdout: "", stderr: "made-up fault" };
const killed: ProgramResult = { code: null, stdout: "", stderr: "" };

/** A run that the stand-in was asked for. It ends when the test says so, or when it is killed. */
type Run = {
  file: string;
  signal: AbortSignal;
  end: (result: ProgramResult) => void;
};

/** A transcriber whose runs the test ends by hand, and the runs it has started. */
function byHand() {
  const runs: Run[] = [];
  const run: RunProgram = (_bin, args, { signal }) =>
    new Promise((resolve) => {
      signal.addEventListener("abort", () => resolve(killed));
      runs.push({ file: args[args.indexOf("-f") + 1] ?? "", signal, end: resolve });
    });
  /** Waits until this many runs have started. It uses no timer, since a test may have stopped them. */
  const started = async (count: number): Promise<Run> => {
    const giveUpAt = performance.now() + 4_000;
    while (runs.length < count) {
      if (performance.now() > giveUpAt) throw new Error(`Run ${count} never started`);
      await new Promise((resolve) => setImmediate(resolve));
    }
    return runs[count - 1] as Run;
  };
  return { transcriber: createTranscriber({ bin, model, run }), runs, started };
}

/** Lets everything that is ready go on, file work included, so that what hasn't begun by then waits. */
async function settle() {
  for (let round = 0; round < 50; round++) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

const stopTimers = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });

afterEach(() => {
  vi.useRealTimers();
});

describe("the text", () => {
  it.each([
    ["two lines", "\n What is left to do\n  this week?\n", "What is left to do this week?"],
    ["nothing", "", ""],
    ["a note in square brackets", "\n [BLANK_AUDIO]\n", ""],
    ["a note in round brackets", "\n (wind blowing)", ""],
    ["a note beside words", "\n [noise] Hello", "[noise] Hello"],
    ["words between two notes", "\n [noise] Hello [noise]", "[noise] Hello [noise]"],
  ])("is right for %s", async (_what, stdout, text) => {
    const transcriber = createTranscriber({ bin, model, run: async () => heard(stdout) });

    expect(await transcriber.transcribe(wav, log)).toBe(text);
  });
});

describe("the recording's file", () => {
  it.each<{ how: string; end: (run: Run, stop: () => Promise<void>) => unknown; works?: true }>([
    { how: "worked", end: (run) => run.end(heard(" Hello")), works: true },
    { how: "failed", end: (run) => run.end(failed) },
    { how: "took too long", end: () => vi.advanceTimersByTime(60_000) },
    { how: "was cut short by a stop", end: (_run, stop) => stop() },
  ])("is only the user's during a run, and gone after one that $how", async (row) => {
    stopTimers();
    const { transcriber, started } = byHand();
    const ended = transcriber.transcribe(wav, log).then(
      () => "worked",
      () => "failed",
    );
    const run = await started(1);

    expect(statSync(run.file).mode & 0o777).toBe(0o600);
    expect(statSync(dirname(run.file)).mode & 0o777).toBe(0o700);
    expect(readFileSync(run.file)).toEqual(wav);

    await row.end(run, transcriber.stop);
    expect(await ended).toBe(row.works ? "worked" : "failed");
    expect(existsSync(dirname(run.file))).toBe(false);
  });
});

describe("the time limit", () => {
  it("kills a run after 60 seconds and not before, and fails", async () => {
    stopTimers();
    const details: object[] = [];
    const { transcriber, started } = byHand();
    const ended = transcriber
      .transcribe(wav, { error: (facts) => details.push(facts) })
      .catch((error: unknown) => error);
    const { signal } = await started(1);

    vi.advanceTimersByTime(59_999);
    expect(signal.aborted).toBe(false);
    vi.advanceTimersByTime(1);
    expect(signal.aborted).toBe(true);
    expect(await ended).toMatchObject({ statusCode: 500, code: "transcription_failed" });
    expect(details).toEqual([{ exitCode: null, stderr: "", timedOut: true }]);
  });

  it("begins with the run, and not while it waits for another", async () => {
    stopTimers();
    const { transcriber, started } = byHand();
    const first = transcriber.transcribe(wav, log);
    const second = transcriber.transcribe(wav, log);
    const firstRun = await started(1);
    vi.advanceTimersByTime(50_000);
    firstRun.end(heard(" One"));
    await first;
    const secondRun = await started(2);

    vi.advanceTimersByTime(59_999);
    expect(secondRun.signal.aborted).toBe(false);
    secondRun.end(heard(" Two"));
    expect(await second).toBe("Two");
  });
});

describe("the queue", () => {
  it.each([
    { how: "works", result: heard(" One") },
    { how: "fails", result: failed },
  ])("runs a second recording only after a first that $how", async ({ result }) => {
    const { transcriber, runs, started } = byHand();
    const first = transcriber.transcribe(wav, log).catch(() => "failed");
    const second = transcriber.transcribe(wav, log);
    const firstRun = await started(1);
    await settle();
    expect(runs).toHaveLength(1);

    firstRun.end(result);
    await first;
    (await started(2)).end(heard(" Two"));
    expect(await second).toBe("Two");
  });

  it("starts none of those that wait, and none that comes later, once it is stopped", async () => {
    const { transcriber, runs, started } = byHand();
    const ended = [transcriber.transcribe(wav, log), transcriber.transcribe(wav, log)];
    const results = Promise.allSettled(ended);
    await started(1);
    await transcriber.stop();

    await expect(transcriber.transcribe(wav, log)).rejects.toThrow("couldn't be transcribed");
    expect((await results).map(({ status }) => status)).toEqual(["rejected", "rejected"]);
    expect(runs).toHaveLength(1);
  });
});
