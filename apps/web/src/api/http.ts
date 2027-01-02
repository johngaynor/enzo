import { ApiErrorSchema, type ApiIssue } from "@enzo/shared";
import { notFound } from "@tanstack/react-router";

/** Anything that can check a response's shape. Every Zod schema fits. */
export type Parser<T> = { parse: (data: unknown) => T };

/**
 * The server answered, but not with success. For /api the body is the error
 * shape in @enzo/shared: `message` is its sentence for a person, `code` is
 * what to branch on, and `issues` lists what was wrong with the input.
 */
export class HttpError extends Error {
  readonly status: number;
  readonly body: unknown;
  readonly code: string | undefined;
  readonly issues: ApiIssue[];

  constructor(status: number, body: unknown) {
    const parsed = ApiErrorSchema.safeParse(body);
    super(parsed.success ? parsed.data.error : `The server answered ${status}`);
    this.name = "HttpError";
    this.status = status;
    this.body = body;
    this.code = parsed.success ? parsed.data.code : undefined;
    this.issues = parsed.success ? (parsed.data.issues ?? []) : [];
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

/** The caller's signal joined with the timeout. Older phones lack `AbortSignal.any`, and there the caller's wins. */
function withTimeout(signal: AbortSignal | undefined, timeoutMs: number): AbortSignal {
  const timeout = AbortSignal.timeout(timeoutMs);
  if (!signal) {
    return timeout;
  }
  return typeof AbortSignal.any === "function" ? AbortSignal.any([signal, timeout]) : signal;
}

async function request<T>(
  path: string,
  parser: Parser<T>,
  init: RequestInit & { signal?: AbortSignal },
  timeoutMs = ANSWER_TIMEOUT_MS,
): Promise<T> {
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, { ...init, signal: withTimeout(init.signal, timeoutMs) });
    body = await readJson(response);
  } catch (error) {
    // The caller cancelled, as when a navigation is dropped. That isn't a failure.
    if (init.signal?.aborted) {
      throw error;
    }
    // Anything else, a timeout included, means no answer came.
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

export type SendFileOptions = {
  body: Uint8Array<ArrayBuffer>;
  /** What the bytes are, such as "audio/wav". */
  type: string;
  /** How long to wait for the answer, since work on a file can take longer than `ANSWER_TIMEOUT_MS`. */
  timeoutMs: number;
  signal?: AbortSignal;
};

/** Posts a file's bytes to the server and checks the answer's shape. */
export function sendFile<T>(
  path: string,
  parser: Parser<T>,
  { body, type, timeoutMs, signal }: SendFileOptions,
): Promise<T> {
  const headers = { Accept: "application/json", "Content-Type": type };
  return request(path, parser, { method: "POST", headers, body, signal }, timeoutMs);
}

/**
 * Posts to the server and gives the answer's body to read as it arrives. It
 * waits for as long as it takes, since a streamed answer has no first byte
 * until there is something to say. Only the caller's signal ends the wait.
 */
export async function sendForStream(
  path: string,
  options: { body: unknown; signal: AbortSignal },
): Promise<ReadableStream<Uint8Array>> {
  const { signal } = options;
  let response: Response;
  let body: unknown;
  try {
    response = await fetch(path, {
      method: "POST",
      headers: { Accept: "text/event-stream", "Content-Type": "application/json" },
      body: JSON.stringify(options.body),
      signal,
    });
    if (response.ok && response.body) {
      return response.body;
    }
    body = await readJson(response);
  } catch (error) {
    if (signal.aborted) {
      throw error;
    }
    throw new UnreachableError(error);
  }
  throw new HttpError(response.status, body);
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
