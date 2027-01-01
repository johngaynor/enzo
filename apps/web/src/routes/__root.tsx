import { createRootRouteWithContext, Outlet } from "@tanstack/react-router";
import type { RouterContext } from "../router.tsx";

// The page layout and navigation go here once the design system has them.
export const Route = createRootRouteWithContext<RouterContext>()({
  component: Outlet,
});
