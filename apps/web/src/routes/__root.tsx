import { createRootRouteWithContext } from "@tanstack/react-router";
import type { RouterContext } from "../router.tsx";
import { RootLayout } from "../screens/RootLayout.tsx";

export const Route = createRootRouteWithContext<RouterContext>()({
  component: RootLayout,
});
