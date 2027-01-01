import { getRouteApi, Outlet } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { UnreachableScreen } from "./UnreachableScreen.tsx";

const root = getRouteApi("__root__");

/**
 * Wraps every screen. The page layout and navigation go here once the design
 * system has them. While the server can't be reached it shows that and
 * nothing else, so no screen is left showing old data.
 */
export function RootLayout() {
  const connection = root.useRouteContext({ select: (context) => context.connection });
  const reachable = useSyncExternalStore(connection.subscribe, connection.isReachable);

  return reachable ? <Outlet /> : <UnreachableScreen />;
}
