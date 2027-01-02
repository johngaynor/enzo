/** The samples a second of a recording, which is what whisper.cpp reads. */
export const SAMPLE_RATE = 16_000;

const HEADER_BYTES = 44;
const SAMPLE_BYTES = 2;

/**
 * The bytes of a WAV file with one channel of 16-bit samples, at `SAMPLE_RATE`. The samples
 * are from -1 to 1, and louder ones are cut to that.
 */
export function toWav(samples: Float32Array): Uint8Array<ArrayBuffer> {
  const dataBytes = samples.length * SAMPLE_BYTES;
  const wav = new Uint8Array(HEADER_BYTES + dataBytes);
  const view = new DataView(wav.buffer);
  const write = (at: number, word: string) => wav.set(new TextEncoder().encode(word), at);

  write(0, "RIFF");
  view.setUint32(4, wav.length - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  // The size of this part, then plain samples, in one channel.
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, SAMPLE_RATE, true);
  view.setUint32(28, SAMPLE_RATE * SAMPLE_BYTES, true);
  view.setUint16(32, SAMPLE_BYTES, true);
  view.setUint16(34, SAMPLE_BYTES * 8, true);
  write(36, "data");
  view.setUint32(40, dataBytes, true);

  samples.forEach((sample, index) => {
    // There is one more step below 0 than above it.
    const loudest = sample < 0 ? 0x8000 : 0x7fff;
    const value = Math.round(Math.min(Math.max(sample, -1), 1) * loudest);
    view.setInt16(HEADER_BYTES + index * SAMPLE_BYTES, value, true);
  });
  return wav;
}
