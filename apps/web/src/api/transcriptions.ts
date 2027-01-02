import { TranscriptionSchema } from "@enzo/shared";
import { useMutation } from "@tanstack/react-query";
import { sendFile } from "./http.ts";

/**
 * How long to wait for a recording's text. The server gives each one up to 60 seconds, and
 * transcribes one at a time, so this leaves room for one that has to wait for another.
 */
const TRANSCRIBE_TIMEOUT_MS = 150_000;

export type RecordingToSend = { wav: Uint8Array<ArrayBuffer>; signal: AbortSignal };

/** Sends a recording, and gives what was said in it. The server keeps nothing, so no query changes. */
export function useTranscribeRecording() {
  return useMutation({
    mutationFn: ({ wav, signal }: RecordingToSend) =>
      sendFile("/api/transcriptions", TranscriptionSchema, {
        body: wav,
        type: "audio/wav",
        timeoutMs: TRANSCRIBE_TIMEOUT_MS,
        signal,
      }),
  });
}
