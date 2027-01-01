import { API_ERROR_CODES, type ApiError } from "@enzo/shared";
import {
  hasZodFastifySchemaValidationErrors,
  isResponseSerializationError,
} from "@fastify/type-provider-zod";
import type { FastifyInstance } from "fastify";
import { AppError } from "./domain/errors.ts";

function statusOf(error: unknown): number | undefined {
  if (typeof error === "object" && error !== null && "statusCode" in error) {
    const status = error.statusCode;
    if (typeof status === "number" && status >= 400 && status < 600) {
      return status;
    }
  }
  return undefined;
}

/**
 * Sets the one error handler and the one answer for an unknown /api path.
 * Every error leaves the server as an ApiError from @enzo/shared.
 */
export function setErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((error, request, reply) => {
    // A response that doesn't fit its schema is the server's fault, not the caller's.
    if (isResponseSerializationError(error)) {
      request.log.error({ err: error }, "A response didn't fit its schema");
      return reply.code(500).send(internalError());
    }

    if (hasZodFastifySchemaValidationErrors(error)) {
      const body: ApiError = {
        error: "Some of what was sent isn't valid.",
        code: API_ERROR_CODES.invalidInput,
        issues: error.validation.map((issue) => ({
          path: issue.instancePath,
          message: issue.message ?? "Not valid",
        })),
      };
      return reply.code(400).send(body);
    }

    if (error instanceof AppError) {
      const body: ApiError = { error: error.message, code: error.code };
      return reply.code(error.statusCode).send(body);
    }

    // Fastify's own refusals, such as a body that is too large or isn't JSON.
    const status = statusOf(error);
    if (status !== undefined && status < 500 && error instanceof Error) {
      const body: ApiError = { error: error.message, code: API_ERROR_CODES.badRequest };
      return reply.code(status).send(body);
    }

    // Anything else is a surprise. Log all of it and tell the caller nothing.
    request.log.error({ err: error }, "An unexpected error");
    return reply.code(500).send(internalError());
  });
}

function internalError(): ApiError {
  return { error: "Something went wrong on the server.", code: API_ERROR_CODES.internal };
}

export function notFoundError(): ApiError {
  return { error: "There is nothing at this address.", code: API_ERROR_CODES.notFound };
}
