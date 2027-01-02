import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { TEST_NOW } from "../apps/server/src/testApp.ts";
import { withEnzo } from "./enzo.ts";

const HEARD = "What is left this week?";
const SPEAKS_FOR_MS = 1_500;

/**
 * Runs in the page, before its own code: a microphone that hears a tone. Chromium has a made-up
 * one of its own, but on a Mac that waits for the sound system, which a test may not reach.
 */
function hearTone() {
  const RATE = 48_000;
  // 10 ms of sound.
  const FRAMES = RATE / 100;
  // TypeScript doesn't know it, since only Chromium has it.
  const { MediaStreamTrackGenerator } = window as unknown as {
    MediaStreamTrackGenerator: new (init: {
      kind: "audio";
    }) => MediaStreamTrack & { writable: WritableStream<AudioData> };
  };
  navigator.mediaDevices.getUserMedia = async () => {
    const track = new MediaStreamTrackGenerator({ kind: "audio" });
    const writer = track.writable.getWriter();
    let frame = 0;
    const timer = setInterval(() => {
      const wave = (_: unknown, index: number) =>
        0.5 * Math.sin((2 * Math.PI * 440 * (frame + index)) / RATE);
      const sound = new AudioData({
        format: "f32-planar",
        sampleRate: RATE,
        numberOfFrames: FRAMES,
        numberOfChannels: 1,
        timestamp: (frame / RATE) * 1_000_000,
        data: Float32Array.from({ length: FRAMES }, wave),
      });
      frame += FRAMES;
      // It refuses once the page has stopped the track.
      writer.write(sound).catch(() => clearInterval(timer));
    }, 10);
    return new MediaStream([track]);
  };
}

it("records with the browser's own recorder, and sends a WAV that whisper.cpp reads", async () => {
  const folder = mkdtempSync(join(tmpdir(), "enzo-whisper-"));
  onTestFinished(() => rmSync(folder, { recursive: true }));
  const bin = join(folder, "whisper-cli");
  const model = join(folder, "model.bin");
  writeFileSync(bin, "");
  writeFileSync(model, "");

  const recordings: Buffer[] = [];
  const whisper = {
    bin,
    model,
    run: async (_file: string, args: string[]) => {
      recordings.push(await readFile(args[args.indexOf("-f") + 1] ?? ""));
      return { code: 0, stdout: `\n ${HEARD}`, stderr: "" };
    },
  };

  await withEnzo({ whisper }, async ({ page, setTime }) => {
    await page.addInitScript(hearTone);
    await page.goto("/chat");
    await page.getByRole("button", { name: "Dictate a question" }).click();
    const stop = page.getByRole("button", { name: "Stop recording" });
    await stop.waitFor();
    await page.waitForTimeout(SPEAKS_FOR_MS);
    // The page's clock stands still, and says how long the recording was.
    await setTime(new Date(TEST_NOW.getTime() + SPEAKS_FOR_MS));
    await stop.click();

    const box = page.getByRole("textbox", { name: "Ask Enzo" });
    await expect.poll(() => box.inputValue(), { timeout: 10_000 }).toBe(HEARD);
  });

  expect(recordings).toHaveLength(1);
  const wav = recordings[0] ?? Buffer.alloc(0);
  expect({
    channels: wav.readUInt16LE(22),
    samplesPerSecond: wav.readUInt32LE(24),
    bitsPerSample: wav.readUInt16LE(34),
  }).toEqual({ channels: 1, samplesPerSecond: 16_000, bitsPerSample: 16 });
  const samples = Array.from({ length: (wav.length - 44) / 2 }, (_, index) =>
    wav.readInt16LE(44 + index * 2),
  );
  // At least half a second of it is there, also on a slow machine, and it isn't silence.
  expect(samples.length).toBeGreaterThan(8_000);
  expect(samples.some((sample) => Math.abs(sample) > 328)).toBe(true);
});
