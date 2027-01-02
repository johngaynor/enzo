import { z } from "zod";

/** The most that one recording may be: 4 MB, which holds 2 minutes of 16 kHz mono 16-bit WAV. */
export const MAX_RECORDING_BYTES = 4 * 1024 * 1024;

/** What POST /api/transcriptions answers. `text` is empty when nothing was heard. */
export const TranscriptionSchema = z.object({ text: z.string() });
export type Transcription = z.infer<typeof TranscriptionSchema>;
