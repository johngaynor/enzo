import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { hostNameOf, originHostNameOf } from "./hostCheck.ts";
import { buildTestApp } from "./testApp.ts";

describe("hostNameOf", () => {
  it("drops the port and the capitals", () => {
    expect(hostNameOf("localhost:4317")).toBe("localhost");
    expect(hostNameOf("Studio.Example-Net.ts.net")).toBe("studio.example-net.ts.net");
    expect(hostNameOf("[::1]:4317")).toBe("[::1]");
  });

  it("gives null for a header that is missing or can't be read", () => {
    expect(hostNameOf(undefined)).toBeNull();
    expect(hostNameOf("")).toBeNull();
    expect(hostNameOf("not a host")).toBeNull();
  });
});

describe("originHostNameOf", () => {
  it("reads the host name and gives null for `null`", () => {
    expect(originHostNameOf("http://localhost:5173")).toBe("localhost");
    expect(originHostNameOf("null")).toBeNull();
  });
});

describe("the host check", () => {
  async function get(headers: Record<string, string>, allowedHosts?: string[]) {
    const { app } = await buildTestApp({ allowedHosts });
    const response = await app.inject({ method: "GET", url: "/api/health", headers });
    await app.close();
    return response;
  }

  it("answers a request addressed to this computer", async () => {
    expect((await get({ host: "localhost:4317" })).statusCode).toBe(200);
    expect((await get({ host: "127.0.0.1:4317" })).statusCode).toBe(200);
  });

  it("answers a name on the list and refuses one that only looks like it", async () => {
    const allowed = ["localhost", "studio.example-net.ts.net"];
    expect((await get({ host: "studio.example-net.ts.net" }, allowed)).statusCode).toBe(200);
    expect(
      (await get({ host: "studio.example-net.ts.net.evil.example" }, allowed)).statusCode,
    ).toBe(403);
    expect((await get({ host: "localhost.evil.example" }, allowed)).statusCode).toBe(403);
  });

  it("refuses a name that isn't on the list, in the error shape", async () => {
    const response = await get({ host: "rebound.evil.example:4317" });

    expect(response.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("host_not_allowed");
  });

  it("refuses a request sent by a page on another site", async () => {
    expect((await get({ host: "localhost:4317", origin: "https://evil.example" })).statusCode).toBe(
      403,
    );
    expect((await get({ host: "localhost:4317", origin: "null" })).statusCode).toBe(403);
  });

  it("answers the web app in development, which is on another port", async () => {
    expect(
      (await get({ host: "localhost:5173", origin: "http://localhost:5173" })).statusCode,
    ).toBe(200);
  });
});
