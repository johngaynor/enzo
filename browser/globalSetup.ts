import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    /** The folder of the built web app. */
    webRoot: string;
  }
}

const webDir = fileURLToPath(new URL("../apps/web", import.meta.url));

/** Builds the web app once for all of the browser tests, outside the repo. */
export default async function setup(project: TestProject): Promise<() => void> {
  const outDir = mkdtempSync(join(tmpdir(), "enzo-browser-web-"));
  const remove = () => rmSync(outDir, { recursive: true, force: true });

  // Vitest sets this to "test", and Vite would then build React for development.
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    await build({
      root: webDir,
      configFile: join(webDir, "vite.config.ts"),
      logLevel: "warn",
      build: { outDir, emptyOutDir: true },
    });
  } catch (error) {
    remove();
    throw error;
  } finally {
    if (before === undefined) {
      delete process.env.NODE_ENV;
    } else {
      process.env.NODE_ENV = before;
    }
  }

  project.provide("webRoot", outDir);
  return remove;
}
