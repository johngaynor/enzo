import { SAMPLE_RATE } from "./wav.ts";

/** The longest that a recording may be. */
export const MAX_RECORDING_MS = 2 * 60_000;

/** Whether the page may ask for the microphone. A browser allows it only over HTTPS or on `localhost`. */
export function canRecord(): boolean {
  return window.isSecureContext && typeof navigator.mediaDevices?.getUserMedia === "function";
}

/** Asks for the microphone, which stays on until `letGo`. Fails when John or the browser refuses it. */
export function openMicrophone(): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({ audio: true });
}

/** Turns the microphone off. */
export function letGo(microphone: MediaStream): void {
  for (const track of microphone.getTracks()) {
    track.stop();
  }
}

/**
 * Starts a recording, and gives what ends it. Once it has ended, also when the browser ends
 * it by itself, the microphone is off and `onEnded` gets what was recorded, in the browser's
 * own format. When it can't be started it throws, and the microphone is off too.
 */
export function startRecording(
  microphone: MediaStream,
  onEnded: (recorded: Blob) => void,
): () => void {
  try {
    const recorder = new MediaRecorder(microphone);
    const parts: Blob[] = [];
    recorder.addEventListener("dataavailable", ({ data }) => parts.push(data));
    recorder.addEventListener("stop", () => {
      letGo(microphone);
      onEnded(new Blob(parts, { type: recorder.mimeType }));
    });
    recorder.start();
    return () => {
      if (recorder.state !== "inactive") {
        recorder.stop();
      }
    };
  } catch (error) {
    letGo(microphone);
    throw error;
  }
}

/** Decodes a recording into samples of one channel at `SAMPLE_RATE`, and leaves out what is past the limit. */
export async function samplesOf(recorded: Blob): Promise<Float32Array> {
  // A context decodes to its own rate, whatever the microphone's was. Nothing is played in it.
  const context = new OfflineAudioContext(1, 1, SAMPLE_RATE);
  const sound = await context.decodeAudioData(await recorded.arrayBuffer());
  const channels = Array.from({ length: sound.numberOfChannels }, (_, channel) =>
    sound.getChannelData(channel),
  );
  const most = (MAX_RECORDING_MS / 1_000) * SAMPLE_RATE;
  return new Float32Array(Math.min(sound.length, most)).map(
    (_, index) =>
      channels.reduce((sum, channel) => sum + (channel[index] ?? 0), 0) / channels.length,
  );
}
