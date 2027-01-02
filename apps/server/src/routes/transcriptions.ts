import { API_ERROR_CODES, MAX_RECORDING_BYTES, TranscriptionSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import type { FastifyRequest } from "fastify";
import { z } from "zod";
import { AppError, ConflictError } from "../domain/errors.ts";
import type { Transcriber } from "../speech/transcribe.ts";

export type TranscriptionRouteOptions = { transcriber: Transcriber };

/**
 * POST /api/transcriptions: gives the text of a WAV recording, which is the whole body.
 * The text is empty when nothing was heard. The recording isn't kept, and neither it nor
 * the text is logged. While whisper.cpp isn't set up it answers 409 and reads no body.
 */
export const transcriptionRoutes: FastifyPluginAsyncZod<TranscriptionRouteOptions> = async (
  app,
  { transcriber },
) => {
  // A WAV and nothing else, not even JSON. This holds for the routes of this file only.
  app.removeAllContentTypeParsers();
  app.addContentTypeParser<Buffer>(
    "audio/wav",
    { parseAs: "buffer" },
    async (_request: FastifyRequest, body: Buffer) => body,
  );

  app.addHook("onRequest", async () => {
    if (!transcriber.isSetUp()) {
      throw new ConflictError(
        "Transcription isn't set up on the Mac that runs Enzo.",
        API_ERROR_CODES.transcriptionNotSetUp,
      );
    }
  });
  // A run can outlast the time that a stop may take, and would leave its recording behind.
  app.addHook("preClose", () => transcriber.stop());

  app.setErrorHandler((error) => {
    if (error instanceof Error && "code" in error && error.code === "FST_ERR_CTP_BODY_TOO_LARGE") {
      throw new AppError(
        413,
        API_ERROR_CODES.recordingTooLarge,
        "The recording is too long. It can be at most 2 minutes.",
      );
    }
    // The root's handler sends this one, as it does every other.
    throw error;
  });

  app.post(
    "/",
    {
      bodyLimit: MAX_RECORDING_BYTES,
      // `isWav` checks the body, since a schema's refusal has no code of its own.
      schema: { body: z.unknown(), response: { 200: TranscriptionSchema } },
    },
    async ({ body, log }) => {
      if (!isWav(body)) {
        throw new AppError(400, API_ERROR_CODES.notAWav, "That isn't a WAV recording.");
      }
      return { text: await transcriber.transcribe(body, log) };
    },
  );
};

/** Whether a body starts as a WAV file does: `RIFF`, the size in 4 bytes, then `WAVE`. */
function isWav(body: unknown): body is Buffer {
  return (
    Buffer.isBuffer(body) &&
    body.toString("latin1", 0, 4) === "RIFF" &&
    body.toString("latin1", 8, 12) === "WAVE"
  );
}
