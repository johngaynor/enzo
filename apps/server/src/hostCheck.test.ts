import { ApiErrorSchema } from "@enzo/shared";
import { describe, expect, it } from "vitest";
import { hostNameOf, normalizeHostName } from "./hostCheck.ts";
import { buildTestApp } from "./testApp.ts";

describe("hostNameOf", () => {
  it("drops the port and the capitals", () => {
    expect(hostNameOf("localhost:4317")).toBe("localhost");
    expect(hostNameOf("Studio.Example-Net.ts.net")).toBe("studio.example-net.ts.net");
    expect(hostNameOf("[::1]:4317")).toBe("[::1]");
  });

  it("gives null for a header that is missing or isn't a plain name and port", () => {
    for (const header of [
      undefined,
      "",
      "not a host",
      "evil.example@localhost",
      "localhost/evil.example",
      "localhost?x",
      "localhost#x",
      "localhost:port",
    ]) {
      expect(hostNameOf(header), String(header)).toBeNull();
    }
  });
});

describe("normalizeHostName", () => {
  it("gives a name from the settings the form a Host header has", () => {
    expect(normalizeHostName(" Studio.Example-Net.ts.net ")).toBe("studio.example-net.ts.net");
    expect(normalizeHostName("fd7a:115c:a1e0::7")).toBe("[fd7a:115c:a1e0::7]");
    expect(normalizeHostName("[::1]")).toBe("[::1]");
  });

  it("gives null for a name with a port, a scheme or a path", () => {
    expect(normalizeHostName("studio:4317")).toBeNull();
    expect(normalizeHostName("http://studio.example")).toBeNull();
    expect(normalizeHostName("studio.example/path")).toBeNull();
    expect(normalizeHostName("")).toBeNull();
  });
});

describe("the host check", () => {
  async function send(
    headers: Record<string, string>,
    allowedHosts?: string[],
    method: "GET" | "POST" = "GET",
  ) {
    const { app } = await buildTestApp({ allowedHosts });
    app.post("/api/made-up-action", async () => ({ done: true }));
    const url = method === "GET" ? "/api/health" : "/api/made-up-action";
    const response = await app.inject({ method, url, headers });
    await app.close();
    return response;
  }

  it("answers a request addressed to this computer", async () => {
    expect((await send({ host: "localhost:4317" })).statusCode).toBe(200);
    expect((await send({ host: "127.0.0.1:4317" })).statusCode).toBe(200);
    expect((await send({ host: "[::1]:4317" })).statusCode).toBe(200);
  });

  it("answers a name on the list and refuses one that only looks like it", async () => {
    const allowed = ["localhost", "studio.example-net.ts.net"];
    const statusFor = async (host: string) => (await send({ host }, allowed)).statusCode;

    expect(await statusFor("studio.example-net.ts.net")).toBe(200);
    expect(await statusFor("studio.example-net.ts.net.evil.example")).toBe(403);
    expect(await statusFor("localhost.evil.example")).toBe(403);
    expect(await statusFor("localhost.")).toBe(403);
    expect(await statusFor("evil.example@localhost")).toBe(403);
  });

  it("refuses a name that isn't on the list, in the error shape", async () => {
    const response = await send({ host: "rebound.evil.example:4317" });

    expect(response.statusCode).toBe(403);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("host_not_allowed");
  });

  it("refuses a request sent by a page on another site", async () => {
    const host = "localhost:4317";
    expect((await send({ host, origin: "https://evil.example" })).statusCode).toBe(403);
    expect((await send({ host, origin: "null" })).statusCode).toBe(403);
  });

  it("refuses a write with no body from a page on another port of this computer", async () => {
    const host = "localhost:4317";
    const fromOtherPort = await send({ host, origin: "http://localhost:9999" }, undefined, "POST");
    const fromEnzo = await send({ host, origin: "http://localhost:4317" }, undefined, "POST");

    expect(fromOtherPort.statusCode).toBe(403);
    expect(fromEnzo.statusCode).toBe(200);
  });

  it("answers the web app in development, where Vite passes its own address on", async () => {
    const response = await send({ host: "localhost:5173", origin: "http://localhost:5173" });
    expect(response.statusCode).toBe(200);
  });
});
