import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { render } from "@testing-library/react";
import { vi } from "vitest";
import { createAppRouter } from "../router.tsx";

/** What the stubbed server answers, by path. A number alone is a status with no body. */
export type Answers = Record<string, unknown>;

export type RenderAppOptions = {
  /** The address to open. */
  path?: string;
  /** The clock. */
  now?: Date;
  /** The server's answers. A path that isn't listed gets a 404. */
  answers?: Answers;
};

/** Replaces `fetch` with a server that gives made-up answers. Returns the stub, to assert on calls. */
export function stubServer(answers: Answers) {
  const stub = vi.fn(async (input: RequestInfo | URL) => {
    const path = new URL(String(input), "http://enzo.test").pathname;
    if (!(path in answers)) {
      return Response.json({ error: "Not found", code: "not_found" }, { status: 404 });
    }
    const answer = answers[path];
    if (answer instanceof Response) {
      return answer.clone();
    }
    return Response.json(answer);
  });
  vi.stubGlobal("fetch", stub);
  return stub;
}

/** Renders the whole app at an address, with its own cache, clock and server. */
export function renderApp(options: RenderAppOptions = {}) {
  const { path = "/", now = new Date(2027, 2, 10, 9, 0), answers = {} } = options;
  const fetchStub = stubServer(answers);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const router = createAppRouter(
    { queryClient, now: () => now },
    createMemoryHistory({ initialEntries: [path] }),
  );

  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );

  return { ...view, router, queryClient, fetchStub };
}
