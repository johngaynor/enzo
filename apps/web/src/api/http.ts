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

async function request<T>(path: string, parser: Parser<T>, init: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  const body = await readJson(response);
  if (!response.ok) {
    throw new HttpError(response.status, body);
  }
  return parser.parse(body);
}

/** Reads from the server and checks the answer's shape. */
export function getJson<T>(path: string, parser: Parser<T>, signal?: AbortSignal): Promise<T> {
  return request(path, parser, { headers: { Accept: "application/json" }, signal });
}

/** Writes to the server and checks the answer's shape. */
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
