import { existsSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { ApiErrorSchema, MAX_RECORDING_BYTES } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { ProgramResult, RunProgram } from "../speech/runProgram.ts";
import { buildTestApp, type TestAppOptions } from "../testApp.ts";

// What whisper.cpp 1.9.6 really printed, on a Mac.
const HEARD: ProgramResult = {
  code: 0,
  stdout: "\n What is left to do on the kitchen deliverable this week?",
  stderr:
    "read_audio_data: reading audio data from 'q.wav' ...\nread_audio_data: trying to decode with miniaudio\n",
};
const NOT_AUDIO: ProgramResult = {
  code: 11,
  stdout: "",
  stderr: [
    "read_audio_data: reading audio data from 'bad.wav' ...",
    "read_audio_data: trying to decode with miniaudio",
    "read_audio_data: failed to read audio data",
    "error: failed to read audio file 'bad.wav'",
    "error: 1 input file(s) failed",
    "",
  ].join("\n"),
};

/** The start of a WAV file, then bytes that stand for its sound. */
const wavOf = (sound: string | Buffer) =>
  Buffer.concat([Buffer.from("RIFF\x24\x00\x00\x00WAVE", "latin1"), Buffer.from(sound)]);
const WAV = wavOf("made-up sound");

let folder: string;
let bin: string;
let model: string;

beforeAll(() => {
  folder = mkdtempSync(join(tmpdir(), "enzo-whisper-"));
  bin = join(folder, "whisper-cli");
  model = join(folder, "model.bin");
  writeFileSync(bin, "");
  writeFileSync(model, "");
});

afterAll(() => rmSync(folder, { recursive: true }));

/** An app with transcription set up, whose stand-in gives this result. */
async function buildWith(result: ProgramResult, options: TestAppOptions = {}) {
  const run = vi.fn<RunProgram>(async () => result);
  const { app } = await buildTestApp({ whisper: { bin, model, run }, ...options });
  return { app, run };
}

const send = (
  app: FastifyInstance,
  payload: Buffer | string,
  headers: Record<string, string> = {},
) =>
  app.inject({
    method: "POST",
    url: "/api/transcriptions",
    headers: { "content-type": "audio/wav", ...headers },
    payload,
  });

describe("POST /api/transcriptions", () => {
  it("gives the text that whisper.cpp heard, and runs it with the right arguments", async () => {
    const { app, run } = await buildWith(HEARD);
    const response = await send(app, WAV);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({
      text: "What is left to do on the kitchen deliverable this week?",
    });
    expect(run.mock.calls.map(([file, args]) => [file, ...args])).toEqual([
      [bin, "-m", model, "-f", expect.stringMatching(/\.wav$/), "-l", "en", "-np", "-nt"],
    ]);
    await app.close();
  });

  it("gives an empty text when nothing was heard", async () => {
    const { app } = await buildWith({ ...HEARD, stdout: "\n [BLANK_AUDIO]" });
    const response = await send(app, WAV);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ text: "" });
    await app.close();
  });

  it.each<{
    what: string;
    status: number;
    code: string;
    payload?: Buffer | string;
    headers?: Record<string, string>;
    isSetUp?: false;
  }>([
    {
      what: "a body over 4 MB",
      status: 413,
      code: "recording_too_large",
      payload: wavOf(Buffer.alloc(MAX_RECORDING_BYTES - 11)),
    },
    { what: "a body that isn't a WAV", status: 400, code: "not_a_wav", payload: "ID3 made-up MP3" },
    {
      what: "another RIFF file",
      status: 400,
      code: "not_a_wav",
      payload: Buffer.from("RIFF----AVI made-up film"),
    },
    { what: "an empty body", status: 400, code: "not_a_wav", payload: "" },
    { what: "a server not set up", status: 409, code: "transcription_not_set_up", isSetUp: false },
    {
      what: "a page on another site",
      status: 403,
      code: "host_not_allowed",
      headers: { host: "localhost:4317", origin: "https://evil.example" },
    },
    {
      what: "JSON",
      status: 415,
      code: "bad_request",
      payload: "{}",
      headers: { "content-type": "application/json" },
    },
  ])("refuses $what with $status $code, and runs nothing", async (row) => {
    const run = vi.fn<RunProgram>(async () => HEARD);
    const whisper = row.isSetUp === false ? { run } : { bin, model, run };
    const { app } = await buildTestApp({ whisper });
    const response = await send(app, row.payload ?? WAV, row.headers);

    expect(response.statusCode).toBe(row.status);
    expect(ApiErrorSchema.parse(response.json()).code).toBe(row.code);
    expect(run).not.toHaveBeenCalled();
    await app.close();
  });

  it("takes a recording of exactly 4 MB", async () => {
    const { app } = await buildWith(HEARD);
    const payload = wavOf(Buffer.alloc(MAX_RECORDING_BYTES - 12));
    expect(payload).toHaveLength(4 * 1024 * 1024);

    expect((await send(app, payload)).statusCode).toBe(200);
    await app.close();
  });

  it.each([
    { how: "works", result: { ...HEARD, stdout: " A made-up secret" }, status: 200 },
    { how: "fails", result: { ...NOT_AUDIO, stdout: " A made-up secret" }, status: 500 },
  ])("never logs the text or the audio of a run that $how", async ({ result, status }) => {
    let logged = "";
    const write = (line: string) => {
      logged += line;
    };
    const { app } = await buildWith(result, { logger: { level: "trace", stream: { write } } });
    const response = await send(app, wavOf("a made-up voice"));

    expect(response.statusCode).toBe(status);
    expect(logged).toContain("/api/transcriptions");
    expect(logged).not.toContain("made-up secret");
    expect(logged).not.toContain("made-up voice");
    if (status === 500) {
      expect(response.json()).toEqual({
        error: "The recording couldn't be transcribed.",
        code: "transcription_failed",
      });
      expect(logged).toContain('"exitCode":11');
      expect(logged).toContain(JSON.stringify(result.stderr));
    }
    await app.close();
  });

  it("fails when whisper.cpp can't be started, and logs only the error's name and code", async () => {
    const lines: string[] = [];
    const logger = { level: "info", stream: { write: (line: string) => lines.push(line) } };
    const run: RunProgram = async () => {
      throw Object.assign(new Error("A made-up secret"), { code: "EACCES" });
    };
    const { app } = await buildTestApp({ whisper: { bin, model, run }, logger });
    const response = await send(app, WAV);

    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("transcription_failed");
    expect(lines.join("")).toContain('"errorCode":"EACCES"');
    expect(lines.join("")).not.toContain("made-up secret");
    await app.close();
  });

  it("kills the run when the server stops, and leaves no recording behind", async () => {
    let started: (file: string) => void = () => {};
    const recording = new Promise<string>((resolve) => {
      started = resolve;
    });
    const run: RunProgram = (_bin, args, { signal }) =>
      new Promise((resolve) => {
        signal.addEventListener("abort", () => resolve({ code: null, stdout: "", stderr: "" }));
        started(args[args.indexOf("-f") + 1] ?? "");
      });
    const { app } = await buildTestApp({ whisper: { bin, model, run } });
    const sent = send(app, WAV);
    const file = await recording;
    expect(existsSync(file)).toBe(true);
    await app.close();

    expect(existsSync(dirname(file))).toBe(false);
    expect((await sent).statusCode).toBe(500);
  });
});
