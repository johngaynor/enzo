// @vitest-environment node
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const webDir = fileURLToPath(new URL("..", import.meta.url));
const routeTree = join(webDir, "src", "routeTree.gen.ts");
const PNG_SIGNATURE = "89504e470d0a1a0a";

let outDir: string;
let page: string;
let routeTreeBefore: string;

// One build for every test here, outside the repo.
beforeAll(async () => {
  routeTreeBefore = readFileSync(routeTree, "utf8");
  outDir = mkdtempSync(join(tmpdir(), "enzo-web-build-"));
  // Vitest sets this to "test", and Vite would then build React for development.
  vi.stubEnv("NODE_ENV", "production");
  try {
    await build({
      root: webDir,
      configFile: join(webDir, "vite.config.ts"),
      logLevel: "warn",
      build: { outDir, emptyOutDir: true },
    });
  } finally {
    vi.unstubAllEnvs();
  }
  page = readFileSync(join(outDir, "index.html"), "utf8").replace(/<!--[\s\S]*?-->/g, "");
}, 60_000);

afterAll(() => {
  rmSync(outDir, { recursive: true, force: true });
});

/** The attributes of every such tag in the built page. */
function tags(name: "link" | "meta"): Record<string, string>[] {
  return [...page.matchAll(new RegExp(`<${name}\\b[^>]*>`, "gi"))].map(([tag]) =>
    Object.fromEntries(
      [...tag.matchAll(/([\w-]+)="([^"]*)"/g)].map(([, key = "", value = ""]) => [key, value]),
    ),
  );
}

/** The attributes of each `<link>` in the built page whose `rel` has the word "icon". */
function iconLinks(): Record<string, string>[] {
  return tags("link").filter((link) => link.rel?.split(/\s+/).includes("icon"));
}

/** Where the page's links of one kind lead. */
function linksTo(rel: string): (string | undefined)[] {
  return tags("link")
    .filter((link) => link.rel === rel)
    .map((link) => link.href);
}

/** The contents of every meta tag with this name. */
function metas(name: string): (string | undefined)[] {
  return tags("meta")
    .filter((meta) => meta.name === name)
    .map((meta) => meta.content);
}

type Manifest = { id: string; start_url: string; scope: string; icons: Icon[] };
type Icon = { src: string; sizes: string; type: string; purpose: string };

/** The manifest that the page links. */
function readManifest(): Manifest {
  const [href, ...others] = linksTo("manifest");
  if (!href || others.length > 0) {
    throw new Error("The built page must link one manifest");
  }
  return JSON.parse(readFileSync(join(outDir, href), "utf8"));
}

/** The size of a PNG in the build, as a manifest writes it. */
function pngSize(address: string): string {
  const file = readFileSync(join(outDir, address));
  expect(file.subarray(0, 8).toString("hex"), address).toBe(PNG_SIGNATURE);
  // A PNG's header holds its width at byte 16 and its height at byte 20.
  return `${file.readUInt32BE(16)}x${file.readUInt32BE(20)}`;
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

      expect(pngSize(href)).toBe(link?.sizes);
    },
  );

  it("links a manifest that opens Enzo by itself, in the dark theme's background", () => {
    expect(readManifest()).toMatchObject({
      name: "Enzo",
      short_name: "Enzo",
      id: "/",
      start_url: "/",
      scope: "/",
      display: "standalone",
      background_color: "#100e0d",
      theme_color: "#100e0d",
    });
  });

  it("has every icon that the manifest names, at the size it gives", () => {
    const { icons } = readManifest();

    expect(icons).toEqual([
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ]);
    for (const icon of icons) {
      expect(pngSize(icon.src), icon.src).toBe(icon.sizes);
    }
  });

  it("has what iOS needs to open it full screen, reaching under the status bar", () => {
    expect(page).toContain("<title>Enzo</title>");
    expect(linksTo("apple-touch-icon")).toEqual(["/icons/apple-touch-icon.png"]);
    expect(pngSize("/icons/apple-touch-icon.png")).toBe("180x180");
    for (const [name, content] of [
      ["theme-color", "#100e0d"],
      ["mobile-web-app-capable", "yes"],
      ["apple-mobile-web-app-capable", "yes"],
      ["apple-mobile-web-app-title", "Enzo"],
      // These two put the page under the status bar on purpose. The top bar's inset keeps it clear.
      ["apple-mobile-web-app-status-bar-style", "black-translucent"],
      ["viewport", "width=device-width, initial-scale=1.0, viewport-fit=cover"],
    ] as const) {
      expect(metas(name), name).toEqual([content]);
    }
  });

  it("loads its manifest and icons from Enzo's own server", () => {
    const manifest = readManifest();
    const links = tags("link").filter(({ rel }) => rel === "manifest" || rel?.includes("icon"));
    const addresses = [
      manifest.id,
      manifest.start_url,
      manifest.scope,
      ...manifest.icons.map((icon) => icon.src),
      ...links.map((link) => link.href),
    ];

    for (const address of addresses) {
      expect(address).toMatch(/^\/(?!\/)/);
    }
  });

  it("registers no service worker", () => {
    const scripts = readdirSync(outDir, { recursive: true, encoding: "utf8" }).filter((file) =>
      file.endsWith(".js"),
    );

    expect(scripts).not.toEqual([]);
    for (const script of scripts) {
      const code = readFileSync(join(outDir, script), "utf8");
      expect(/serviceWorker\??\.register/.test(code), script).toBe(false);
    }
  });

  // The build writes this file when it is out of date. If this fails, commit what it wrote.
  it("leaves the committed route tree as it was", () => {
    expect(readFileSync(routeTree, "utf8")).toBe(routeTreeBefore);
  });
});
