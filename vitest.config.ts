import { defineConfig } from "vitest/config";

// One project per package. The project names are the test areas that
// `just test <area>` and `just changed` use, so keep the three in step.
const area = (
  name: string,
  root: string,
  more: { environment?: string; setupFiles?: string[] } = {},
) => ({
  test: {
    name,
    root,
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    environment: "node",
    ...more,
  },
});

export default defineConfig({
  test: {
    projects: [
      // The web app's tests render the router, which needs a DOM.
      area("web", "apps/web", { environment: "jsdom", setupFiles: ["src/test/setup.ts"] }),
      area("server", "apps/server"),
      area("ui", "packages/ui"),
      area("shared", "packages/shared"),
    ],
  },
});
