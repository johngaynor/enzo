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

function isFastifyError(error: unknown): error is Error & { code: string } {
  return (
    error instanceof Error &&
    "code" in error &&
    typeof error.code === "string" &&
    error.code.startsWith("FST_")
  );
}

/**
 * Sets the one error handler, which sends every error a route throws as an
 * ApiError from @enzo/shared. app.ts sends the same shape for a path that
 * doesn't exist and for a URL that can't be read.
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
    // Their messages are safe to show. Another library's error is not, even
    // when it carries a status below 500, so it falls through to the 500.
    const status = statusOf(error);
    if (status !== undefined && status < 500 && isFastifyError(error)) {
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

export function badUrlError(): ApiError {
  return { error: "This address can't be read.", code: API_ERROR_CODES.badRequest };
}
