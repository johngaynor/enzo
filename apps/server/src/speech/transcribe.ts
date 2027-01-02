import { statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { API_ERROR_CODES } from "@enzo/shared";
import { type ChatLog, factsOf } from "../ai/chat.ts";
import { AppError } from "../domain/errors.ts";
import type { ProgramResult, RunProgram } from "./runProgram.ts";

const TIME_LIMIT_MS = 60_000;

/** Only one note, such as `[BLANK_AUDIO]` or `(wind blowing)`, which is no speech. */
const ONE_NOTE = /^(\[[^[\]]*\]|\([^()]*\))$/;

const FAILED_LOG = "A recording couldn't be transcribed";

export type WhisperOptions = {
  /** The full path of `whisper-cli`. Undefined when it isn't set. */
  bin?: string;
  /** The full path of the model's file. Undefined when it isn't set. */
  model?: string;
  /** Starts the program. Tests pass a stand-in, so that none runs the real one. */
  run: RunProgram;
};

export type Transcriber = {
  /** Whether both paths are set and name files that are there now. */
  isSetUp: () => boolean;
  /**
   * Gives the text of a WAV recording, which is empty when nothing was heard. It waits
   * for the recordings that came before. Throws an AppError when it fails.
   */
  transcribe: (wav: Buffer, log: ChatLog) => Promise<string>;
  /**
   * Kills the run under way, and fails those that wait and any that comes later. It is
   * done once the run is gone and its recording is deleted.
   */
  stop: () => Promise<void>;
};

/** Transcribes with whisper.cpp, one recording at a time. It keeps no recording and logs no text. */
export function createTranscriber({ bin, model, run }: WhisperOptions): Transcriber {
  const stopping = new AbortController();
  /** The end of the newest recording, whether it worked or not. */
  let last: Promise<unknown> = Promise.resolve();

  async function transcribeNow(wav: Buffer, log: ChatLog): Promise<string> {
    if (stopping.signal.aborted || bin === undefined || model === undefined) {
      throw failed();
    }
    const tooLong = new AbortController();
    const signal = AbortSignal.any([stopping.signal, tooLong.signal]);
    let result: ProgramResult;
    try {
      result = await withRecording(wav, async (file) => {
        const timer = setTimeout(() => tooLong.abort(), TIME_LIMIT_MS);
        try {
          const args = ["-m", model, "-f", file, "-l", "en", "-np", "-nt"];
          return await run(bin, args, { signal });
        } finally {
          clearTimeout(timer);
        }
      });
    } catch (error) {
      log.error(factsOf(error), FAILED_LOG);
      throw failed();
    }
    if (result.code !== 0) {
      const { code, stderr } = result;
      log.error({ exitCode: code, stderr, timedOut: tooLong.signal.aborted }, FAILED_LOG);
      throw failed();
    }
    return textOf(result.stdout);
  }

  return {
    isSetUp: () => isFile(bin) && isFile(model),
    transcribe: (wav, log) => {
      const text = last.then(() => transcribeNow(wav, log));
      last = text.catch(() => {});
      return text;
    },
    stop: async () => {
      stopping.abort();
      await last;
    },
  };
}

/** Keeps the recording in a file that only the user can read, for as long as the work takes. */
async function withRecording<T>(wav: Buffer, work: (file: string) => Promise<T>): Promise<T> {
  // Node makes this folder for the user alone.
  const folder = await mkdtemp(join(tmpdir(), "enzo-recording-"));
  try {
    const file = join(folder, "recording.wav");
    await writeFile(file, wav, { mode: 0o600 });
    return await work(file);
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}

/** What was said, out of what whisper.cpp printed. */
function textOf(stdout: string): string {
  const text = stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line !== "")
    .join(" ");
  return ONE_NOTE.test(text) ? "" : text;
}

function isFile(path: string | undefined): boolean {
  if (path === undefined) return false;
  try {
    return statSync(path).isFile();
  } catch {
    // Nothing is there, or it can't be reached.
    return false;
  }
}

function failed(): AppError {
  return new AppError(
    500,
    API_ERROR_CODES.transcriptionFailed,
    "The recording couldn't be transcribed.",
  );
}
