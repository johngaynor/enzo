// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const webDir = fileURLToPath(new URL("..", import.meta.url));
const routeTree = join(webDir, "src", "routeTree.gen.ts");
const PNG_SIGNATURE = "89504e470d0a1a0a";

let outDir: string;
let routeTreeBefore: string;

// One build for every test here, outside the repo.
beforeAll(async () => {
  routeTreeBefore = readFileSync(routeTree, "utf8");
  outDir = mkdtempSync(join(tmpdir(), "enzo-web-build-"));
  await build({
    root: webDir,
    configFile: join(webDir, "vite.config.ts"),
    logLevel: "warn",
    build: { outDir, emptyOutDir: true },
  });
}, 60_000);

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

/** The attributes of each `<link>` in the built page whose `rel` has the word "icon". */
function iconLinks(): Record<string, string>[] {
  const page = readFileSync(join(outDir, "index.html"), "utf8");
  return [...page.matchAll(/<link\b[^>]*>/gi)]
    .map(([tag]) =>
      Object.fromEntries(
        [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, name = "", value = ""]) => [name, value]),
      ),
    )
    .filter((link) => link.rel?.split(/\s+/).includes("icon"));
}

describe("the built app", () => {
  it("gives the browser tab two icons", () => {
    expect(iconLinks()).toEqual([
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/icons/favicon-32.png" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/icons/favicon-16.png" },
    ]);
  });

  it.each(["/icons/favicon-32.png", "/icons/favicon-16.png"])(
    "has %s, a PNG of the size the page gives",
    (href) => {
      const link = iconLinks().find((icon) => icon.href === href);
      const file = readFileSync(join(outDir, href));

      expect(file.subarray(0, 8).toString("hex")).toBe(PNG_SIGNATURE);
      // A PNG's header holds its width at byte 16 and its height at byte 20.
      expect(`${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`).toBe(link?.sizes);
    },
  );

  // The build writes this file when it is out of date. If this fails, commit what it wrote.
  it("leaves the committed route tree as it was", () => {
    expect(readFileSync(routeTree, "utf8")).toBe(routeTreeBefore);
  });
});
