import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { StrictMode } from "react";
import { onTestFinished, vi } from "vitest";
import { App } from "../App.tsx";
import { createChat } from "../api/chat.ts";
import { createConnection } from "../api/connection.ts";
import { createQueryClient } from "../api/queryClient.ts";
import { createAppRouter } from "../router.tsx";

/** What a test can see of a request. */
export type StubRequest = { method: string; path: string; search: string; body: unknown };

/**
 * One made-up answer from the server:
 * - data, sent as JSON with status 200
 * - a number alone, which is a status with no body, such as 204
 * - a `Response`, for an error status with a body
 * - an `Error`, which means no answer at all, as when the server is off
 * - a function of the request that returns any of these, or a promise of one.
 *   A promise that never settles is a server that never answers.
 */
export type Answer = unknown | ((request: StubRequest) => unknown);

/**
 * The server's answers. A key is a path, which answers a GET, or a method and
 * a path such as "POST /api/goals". The query string isn't part of the key.
 * Anything that isn't listed answers 404.
 */
export type Answers = Record<string, Answer>;

export type RenderAppOptions = {
  /** The address to open. */
  path?: string;
  /** The clock: one fixed time, or a function for a test that moves it. */
  now?: Date | (() => Date);
  /** The server's answers. Change them later with the returned `server.answers`. */
  answers?: Answers;
};

function toResponse(answer: unknown): Response {
  if (answer instanceof Error || answer instanceof DOMException) {
    throw answer;
  }
  if (answer instanceof Response) {
    return answer.clone();
  }
  if (typeof answer === "number") {
    return new Response(null, { status: answer });
  }
  return Response.json(answer);
}

/**
 * Like the real fetch, makes reading the rest of a body fail once the request's
 * signal gives up, also when the answer has begun already. Once `testOver` says
 * so, it no longer does.
 */
function failOnAbort(response: Response, signal: AbortSignal, testOver: AbortSignal): Response {
  const reader = response.body?.getReader();
  if (!reader) {
    return response;
  }
  const body = new ReadableStream<Uint8Array>({
    start: (controller) => {
      signal.addEventListener("abort", () => controller.error(signal.reason), {
        once: true,
        signal: testOver,
      });
    },
    pull: async (controller) => {
      const { done, value } = await reader.read();
      if (signal.aborted) {
        return;
      }
      if (done) {
        controller.close();
      } else {
        controller.enqueue(value);
      }
    },
  });
  return new Response(body, response);
}

/**
 * Replaces `fetch` with a server that gives made-up answers. Returns the
 * answers, which a test may change as it goes, and every request made.
 */
export function stubServer(answers: Answers = {}) {
  const requests: StubRequest[] = [];
  // A request that still waits when its test ends stays unanswered. Its time limit
  // would otherwise fail it seconds later, when the page it tells may be gone.
  const testOver = new AbortController();
  onTestFinished(() => testOver.abort());

  const fetchStub = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const from = input instanceof Request ? input : undefined;
    const url = new URL(from ? from.url : String(input), "http://enzo.test");
    const method = (init?.method ?? from?.method ?? "GET").toUpperCase();
    const rawBody = typeof init?.body === "string" ? init.body : undefined;
    const request: StubRequest = {
      method,
      path: url.pathname,
      search: url.search,
      body: rawBody === undefined ? undefined : JSON.parse(rawBody),
    };
    requests.push(request);

    const key = `${method} ${url.pathname}`;
    const answer =
      key in answers ? answers[key] : method === "GET" ? answers[url.pathname] : undefined;
    if (answer === undefined) {
      return Response.json({ error: "Not found", code: "not_found" }, { status: 404 });
    }
    const pending = Promise.resolve(typeof answer === "function" ? answer(request) : answer);
    // Like the real fetch, give up when the request's signal says so.
    const signal = init?.signal;
    if (!signal) {
      return toResponse(await pending);
    }
    const aborted = new Promise<never>((_, reject) => {
      if (signal.aborted) {
        reject(signal.reason);
      }
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
        signal: testOver.signal,
      });
    });
    const response = toResponse(await Promise.race([pending, aborted]));
    return failOnAbort(response, signal, testOver.signal);
  });

  vi.stubGlobal("fetch", fetchStub);
  return { answers, requests, fetchStub };
}

/** The app's router at an address, with its own cache, clock and server. */
function prepareApp(options: RenderAppOptions) {
  const { path = "/", now = new Date(2027, 2, 10, 9, 0), answers = {} } = options;
  const server = stubServer(answers);
  const connection = createConnection();
  // The app's own query client, but a failure shows at once rather than after a retry.
  const queryClient = createQueryClient({ connection, retries: 0 });
  const chat = createChat({ connection, queryClient });
  const router = createAppRouter(
    { queryClient, connection, chat, now: typeof now === "function" ? now : () => now },
    createMemoryHistory({ initialEntries: [path] }),
  );

  return { router, queryClient, connection, server };
}

/** Renders every screen at an address, with its own cache, clock and server, and no opening. */
export function renderApp(options: RenderAppOptions = {}) {
  const app = prepareApp(options);
  return { ...render(<RouterProvider router={app.router} />), ...app };
}

/** The same with the opening over it, as `main.tsx` renders it, on a device that allows motion. */
export function renderWholeApp(options: RenderAppOptions = {}) {
  // jsdom has no `matchMedia`.
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const app = prepareApp(options);
  const view = render(
    <StrictMode>
      <App router={app.router} />
    </StrictMode>,
  );
  return { ...view, ...app };
}
