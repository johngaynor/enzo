import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it, onTestFinished } from "vitest";
import { withEnzo } from "./enzo.ts";

/** Another server on this computer, and how many connections it has had. */
async function startOtherServer() {
  const server = createServer((_request, response) => response.end());
  let connections = 0;
  server.on("connection", () => {
    connections += 1;
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  const { port } = server.address() as AddressInfo;
  return { host: `127.0.0.1:${port}`, connections: () => connections };
}

// Each runs in the page, and ends once the page knows that it gets nothing.
const askForImage = (address: string) =>
  new Promise<void>((resolve) => {
    const image = new Image();
    image.addEventListener("error", () => resolve());
    image.src = address;
  });
const openSocket = (address: string) =>
  new Promise<void>((resolve) => {
    new WebSocket(address).addEventListener("close", () => resolve());
  });

describe("withEnzo", () => {
  it.each([
    { what: "an image", scheme: "http", ask: askForImage },
    { what: "a WebSocket", scheme: "ws", ask: openSocket },
  ])(
    "fails a test whose page asks another host for $what, which never gets there",
    async ({ scheme, ask }) => {
      const other = await startOtherServer();
      const address = `${scheme}://${other.host}/outside`;

      const test = withEnzo({}, async ({ page }) => {
        await page.goto("/");
        await page.evaluate(ask, address);
      });

      await expect(test).rejects.toThrow(
        `The page asked for an address that isn't Enzo's own server: ${address}`,
      );
      expect(other.connections()).toBe(0);
    },
  );

  it("moves the server's clock and the page's together, as often as a test asks", async () => {
    await withEnzo({}, async ({ page, setTime }) => {
      await page.goto("/");

      for (const [time, today] of [
        [new Date(2027, 2, 10, 23, 59), "2027-03-10"],
        [new Date(2027, 2, 11, 0, 1), "2027-03-11"],
      ] as const) {
        await setTime(time);

        expect(await page.evaluate(() => Date.now())).toBe(time.getTime());
        const health = await page.evaluate(async () => (await fetch("/api/health")).json());
        expect(health).toMatchObject({ today });
      }
    });
  });
});
