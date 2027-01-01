import { getRouteApi, Outlet } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { UnreachableScreen } from "./UnreachableScreen.tsx";

const root = getRouteApi("__root__");

/**
 * Wraps every screen. The page layout and navigation go here once the design
 * system has them.
 *
 * While the server can't be reached, the screen is hidden and the unreachable
 * screen shows in its place, so nothing stale is visible. The screen stays
 * mounted, so a half-typed draft or a failed write is still there afterwards.
 */
export function RootLayout() {
  const connection = root.useRouteContext({ select: (context) => context.connection });
  const reachable = useSyncExternalStore(connection.subscribe, connection.isReachable);

  return (
    <>
      <div hidden={!reachable}>
        <Outlet />
      </div>
      {reachable ? null : <UnreachableScreen />}
    </>
  );
}
