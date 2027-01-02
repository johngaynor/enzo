import { OpeningScreen } from "@enzo/ui";
import { RouterProvider, useRouterState } from "@tanstack/react-router";
import { useState } from "react";
import type { createAppRouter } from "./router.tsx";

export type AppProps = { router: ReturnType<typeof createAppRouter> };

/**
 * Every screen, and over them the opening: once for each load of the page, until
 * its dial has revved and the router's first load has ended, also when it failed.
 */
export function App({ router }: AppProps) {
  const [revEnded, setRevEnded] = useState(false);
  // The router sets this at the end of each load, and never unsets it.
  const loaded = useRouterState({
    router,
    select: ({ resolvedLocation }) => resolvedLocation !== undefined,
  });
  const opening = !(revEnded && loaded);

  return (
    <>
      {opening && <OpeningScreen onRevEnd={() => setRevEnded(true)} />}
      {/* It stays when the opening goes, so that the screens aren't mounted again. */}
      <div inert={opening}>
        <RouterProvider router={router} />
      </div>
    </>
  );
}
