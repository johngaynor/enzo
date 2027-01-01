import { defineConfig } from "vitest/config";

// One project per package. The project names are the test areas that
// `just test <area>` and `just changed` use, so keep the three in step.
const area = (name: string, root: string) => ({
  test: {
    name,
    root,
    include: ["src/**/*.test.{ts,tsx}", "test/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});

export default defineConfig({
  test: {
    projects: [
      area("web", "apps/web"),
      area("server", "apps/server"),
      area("ui", "packages/ui"),
      area("shared", "packages/shared"),
    ],
  },
});
