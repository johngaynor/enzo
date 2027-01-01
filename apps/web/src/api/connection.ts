import { getRouteApi } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

const root = getRouteApi("__root__");

/**
 * Whether the server could be reached the last time anything asked.
 * The query client marks it unreachable, and the root route shows
 * that in place of every screen, so nothing stale stays visible.
 */
export type Connection = {
  isReachable: () => boolean;
  set: (reachable: boolean) => void;
  subscribe: (listener: () => void) => () => void;
};

export function createConnection(): Connection {
  let reachable = true;
  const listeners = new Set<() => void>();

  return {
    isReachable: () => reachable,
    set: (next) => {
      if (next === reachable) {
        return;
      }
      reachable = next;
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
  };
}

/** Whether the server can be reached, kept up to date. */
export function useReachable(): boolean {
  const connection = root.useRouteContext({ select: (context) => context.connection });
  return useSyncExternalStore(connection.subscribe, connection.isReachable);
}
