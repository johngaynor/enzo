import type { QueryClient } from "@tanstack/react-query";
import { createRouter, type RouterHistory } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen.ts";
import { ErrorScreen, NotFoundScreen, PendingScreen } from "./screens/fallbacks.tsx";

/** What every loader and screen can reach without importing it. */
export type RouterContext = {
  queryClient: QueryClient;
  /** The clock. Tests pass their own. */
  now: () => Date;
};

/** Builds the router. `main.tsx` calls it once, and each test calls it with its own context and history. */
export function createAppRouter(context: RouterContext, history?: RouterHistory) {
  return createRouter({
    routeTree,
    context,
    history,
    defaultPreload: "intent",
    // Query decides what is fresh, so the router keeps no preload cache of its own.
    defaultPreloadStaleTime: 0,
    scrollRestoration: true,
    defaultPendingComponent: PendingScreen,
    defaultErrorComponent: ErrorScreen,
    defaultNotFoundComponent: NotFoundScreen,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
}
