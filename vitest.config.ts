import { defineConfig } from "vitest/config";

// One project per package, and one for the browser tests. The project names are
// the test areas that `just test <area>` and `just changed` use, so keep the
// three in step.
const area = (
  name: string,
  root: string,
  more: {
    include?: string[];
    environment?: string;
    setupFiles?: string[];
    globalSetup?: string[];
    testTimeout?: number;
  } = {},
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
      // They need Chromium, so plain `just test` leaves this one out.
      area("browser", "browser", {
        include: ["**/*.test.ts"],
        globalSetup: ["./globalSetup.ts"],
        // Well past Playwright's own timeout, whose error says what it waited for.
        testTimeout: 60_000,
      }),
    ],
  },
});
