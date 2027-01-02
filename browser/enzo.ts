import { type BrowserContext, chromium, type Page } from "playwright";
import { inject } from "vitest";
import { buildTestApp, TEST_NOW, type TestAppOptions } from "../apps/server/src/testApp.ts";

export type EnzoOptions = {
  /** A stand-in for whisper.cpp. The server can transcribe only with one. */
  whisper?: TestAppOptions["whisper"];
  /** The time as the test begins. TEST_NOW when left out. */
  now?: Date;
  /** The size of the page. 1280 by 800 when left out. */
  viewport?: { width: number; height: number };
  /**
   * Whether the device allows motion. Left out, it asks for reduced motion, where the
   * opening goes as soon as the first screen has loaded, and not after its whole rev.
   */
  motion?: boolean;
};

export type Enzo = {
  /** An empty page. Open a screen with its path, as in `page.goto("/goals")`. */
  page: Page;
  /** Sets the time on the server and in the page, where it then stands still. The page's timers run on. */
  setTime: (time: Date) => Promise<void>;
};

/**
 * Stops every request to another host than the server's, and adds its address to
 * `outside`. Another port is another host.
 */
async function refuseOtherHosts(
  context: BrowserContext,
  baseURL: string,
  outside: Set<string>,
): Promise<void> {
  const { host } = new URL(baseURL);
  // An address such as `data:` has no host, and loads nothing.
  const isOutside = (url: URL) => url.host !== "" && url.host !== host;

  // The event also sees where a redirect leads, which a route doesn't.
  context.on("request", (request) => {
    if (isOutside(new URL(request.url()))) {
      outside.add(request.url());
    }
  });
  await context.route(isOutside, (route) => route.abort());
  // Chromium reports a WebSocket apart from the requests. Routed, it never connects.
  await context.routeWebSocket(isOutside, async (socket) => {
    outside.add(socket.url());
    await socket.close();
  });
}

/**
 * Runs a test in headless Chromium, against the real server on a free port. The
 * server has an empty database of its own and serves the built web app. Both are
 * closed at the end, also when the test fails.
 *
 * It fails when the page asked for anything from another host, and names the address.
 */
export async function withEnzo(
  options: EnzoOptions,
  body: (enzo: Enzo) => Promise<void>,
): Promise<void> {
  const outside = new Set<string>();
  let failure: { error: unknown } | undefined;
  try {
    await run(options, body, outside);
  } catch (error) {
    failure = { error };
  }
  // First, since a request that was stopped may be why the test failed.
  if (outside.size > 0) {
    throw new Error(
      `The page asked for an address that isn't Enzo's own server: ${[...outside].join(", ")}`,
      { cause: failure?.error },
    );
  }
  if (failure) {
    throw failure.error;
  }
}

async function run(
  { now = TEST_NOW, viewport = { width: 1280, height: 800 }, motion = false, whisper }: EnzoOptions,
  body: (enzo: Enzo) => Promise<void>,
  outside: Set<string>,
): Promise<void> {
  let time = now;
  const { app } = await buildTestApp({
    webRoot: inject("webRoot"),
    now: () => time,
    // Left out and not undefined, which would take the place of the test app's own.
    ...(whisper ? { whisper } : {}),
  });

  try {
    const baseURL = await app.listen({ host: "127.0.0.1", port: 0 });
    const browser = await chromium.launch({
      // A second lock: no name but the server's leads anywhere, whatever asks for it.
      args: ["--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1"],
    });
    try {
      const context = await browser.newContext({
        baseURL,
        viewport,
        reducedMotion: motion ? "no-preference" : "reduce",
      });
      // Shorter than the test's own timeout, so that a failure says what it waited for.
      context.setDefaultTimeout(10_000);
      await refuseOtherHosts(context, baseURL, outside);

      const page = await context.newPage();
      const setTime = async (next: Date) => {
        time = next;
        await page.clock.setFixedTime(next);
      };
      await setTime(now);
      await body({ page, setTime });
    } finally {
      await browser.close();
    }
  } finally {
    await app.close();
  }
}
