import { ToastProvider } from "@enzo/ui";
import { type QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createRouter, type RouterHistory, useRouter } from "@tanstack/react-router";
import type { ReactNode } from "react";
import type { Chat } from "./api/chat.ts";
import type { Connection } from "./api/connection.ts";
import { routeTree } from "./routeTree.gen.ts";
import { ErrorScreen, NotFoundScreen, PendingScreen } from "./screens/fallbacks.tsx";

/** What every loader and screen can reach without importing it. */
export type RouterContext = {
  queryClient: QueryClient;
  connection: Connection;
  /** The live conversation of the Chat screen, which outlives the screen. */
  chat: Chat;
  /** The clock. Tests pass their own. */
  now: () => Date;
};

function Providers({ children }: { children: ReactNode }) {
  const { queryClient } = useRouter().options.context;
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>{children}</ToastProvider>
    </QueryClientProvider>
  );
}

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
    // Show "Loading…" sooner than the default second, so a slow start isn't a blank page.
    defaultPendingMs: 300,
    defaultPendingComponent: PendingScreen,
    defaultErrorComponent: ErrorScreen,
    defaultNotFoundComponent: NotFoundScreen,
    // The one place the query client is provided, so hooks and loaders share it,
    // and the one place toasts are, so that one outlasts the screen that showed it.
    InnerWrap: Providers,
  });
}

declare module "@tanstack/react-router" {
  interface Register {
    router: ReturnType<typeof createAppRouter>;
  }
  interface StaticDataRouteOption {
    /** The item of the navigation that the route's screen belongs to, which `RootLayout` marks. */
    navigationItem?:
      | "today"
      | "goals"
      | "timeline"
      | "work"
      | "mentals"
      | "snapshots"
      | "chat"
      | "settings";
  }
}
