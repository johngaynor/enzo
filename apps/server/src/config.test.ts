import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readConfig } from "./config.ts";

const home = join("/", "made-up", "home");

describe("readConfig", () => {
  it("listens on this computer only and keeps its data outside the repo by default", () => {
    const config = readConfig({}, home);

    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(4317);
    expect(config.databasePath).toBe(join(home, ".enzo", "enzo.db"));
    expect(config.allowedHosts).toEqual(["localhost", "127.0.0.1", "[::1]"]);
  });

  it("adds the listening address and the extra names to the allowed hosts", () => {
    const config = readConfig(
      {
        ENZO_HOST: "100.64.0.7",
        ENZO_PORT: "8080",
        ENZO_DATA_DIR: join("/", "made-up", "data"),
        ENZO_ALLOWED_HOSTS: "Studio.Example-Net.ts.net, studio",
      },
      home,
    );

    expect(config.port).toBe(8080);
    expect(config.databasePath).toBe(join("/", "made-up", "data", "enzo.db"));
    expect(config.allowedHosts).toEqual([
      "localhost",
      "127.0.0.1",
      "[::1]",
      "100.64.0.7",
      "studio.example-net.ts.net",
      "studio",
    ]);
  });

  it("stops with a message that names the bad setting", () => {
    expect(() => readConfig({ ENZO_PORT: "seventy" }, home)).toThrow(/ENZO_PORT/);
    expect(() => readConfig({ ENZO_PORT: "70000" }, home)).toThrow(/ENZO_PORT/);
    expect(() => readConfig({ ENZO_LOG_LEVEL: "loud" }, home)).toThrow(/ENZO_LOG_LEVEL/);
  });
});
