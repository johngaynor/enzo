import { describe, expect, it } from "vitest";
import { toWav } from "./wav.ts";

describe("toWav", () => {
  it("writes the header and then each sample, from a short recording", () => {
    const wav = toWav(new Float32Array([0, 0.5, -0.5, 1, -1, 1.5, -1.5]));
    const view = new DataView(wav.buffer);
    const word = (at: number) => String.fromCharCode(...wav.subarray(at, at + 4));

    expect(wav.byteLength).toBe(44 + 14);
    expect({
      riff: word(0),
      sizeAfterThis: view.getUint32(4, true),
      wave: word(8),
      fmt: word(12),
      fmtSize: view.getUint32(16, true),
      isPcm: view.getUint16(20, true),
      channels: view.getUint16(22, true),
      samplesPerSecond: view.getUint32(24, true),
      bytesPerSecond: view.getUint32(28, true),
      bytesPerSample: view.getUint16(32, true),
      bitsPerSample: view.getUint16(34, true),
      data: word(36),
      dataSize: view.getUint32(40, true),
    }).toEqual({
      riff: "RIFF",
      sizeAfterThis: 36 + 14,
      wave: "WAVE",
      fmt: "fmt ",
      fmtSize: 16,
      isPcm: 1,
      channels: 1,
      samplesPerSecond: 16_000,
      bytesPerSecond: 32_000,
      bytesPerSample: 2,
      bitsPerSample: 16,
      data: "data",
      dataSize: 14,
    });
    const samples = Array.from({ length: 7 }, (_, index) => view.getInt16(44 + index * 2, true));
    // What is past the loudest that a sample can be is cut to it.
    expect(samples).toEqual([0, 16_384, -16_384, 32_767, -32_768, 32_767, -32_768]);
  });
});
