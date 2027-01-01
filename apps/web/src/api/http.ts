import { notFound } from "@tanstack/react-router";

/** Anything that can check a response's shape. Every Zod schema fits. */
export type Parser<T> = { parse: (data: unknown) => T };

/**
 * The server answered, but not with success. `body` is whatever it sent,
 * which for /api is the error shape in @enzo/shared.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly body: unknown;

  constructor(status: number, body: unknown) {
    super(`The server answered ${status}`);
    this.name = "HttpError";
    this.status = status;
    this.body = body;
  }
}

/** The server gave no answer: it is off, out of reach, or took too long. */
export class UnreachableError extends Error {
  constructor(cause: unknown) {
    super("Enzo's server can't be reached", { cause });
    this.name = "UnreachableError";
  }
}

/** How long to wait for an answer before calling the server unreachable. */
export const ANSWER_TIMEOUT_MS = 8000;

export type SendOptions = {
  method: "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
  signal?: AbortSignal;
};

async function readJson(response: Response): Promise<unknown> {
  const text = await response.text();
  if (text === "") {
    return undefined;
  }
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === "object" && error !== null && "name" in error && error.name === "AbortError"
  );
}

async function request<T>(
  path: string,
  parser: Parser<T>,
  init: RequestInit & { signal?: AbortSignal },
): Promise<T> {
  const timeout = AbortSignal.timeout(ANSWER_TIMEOUT_MS);
  const signal = init.signal ? AbortSignal.any([init.signal, timeout]) : timeout;

  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, { ...init, signal });
    body = await readJson(response);
  } catch (error) {
    // A cancelled navigation isn't a failure. Anything else means no answer came.
    if (isAbort(error)) {
      throw error;
    }
    throw new UnreachableError(error);
  }

  if (!response.ok) {
    throw new HttpError(response.status, body);
  }
  return parser.parse(body);
}

/** Reads from the server and checks the answer's shape. */
export function getJson<T>(path: string, parser: Parser<T>, signal?: AbortSignal): Promise<T> {
  return request(path, parser, { headers: { Accept: "application/json" }, signal });
}

/** Writes to the server and checks the answer's shape. An answer with no body parses as `undefined`. */
export function sendJson<T>(path: string, parser: Parser<T>, options: SendOptions): Promise<T> {
  const hasBody = options.body !== undefined;
  return request(path, parser, {
    method: options.method,
    headers: {
      Accept: "application/json",
      ...(hasBody ? { "Content-Type": "application/json" } : {}),
    },
    body: hasBody ? JSON.stringify(options.body) : undefined,
    signal: options.signal,
  });
}

/**
 * For loaders: turns the server's 404 into the not found screen.
 * `await orNotFound(queryClient.query(...))`
 */
export async function orNotFound<T>(promise: Promise<T>): Promise<T> {
  try {
    return await promise;
  } catch (error) {
    if (error instanceof HttpError && error.status === 404) {
      throw notFound();
    }
    throw error;
  }
}
