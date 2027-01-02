import { isNotFound } from "@tanstack/react-router";
import { describe, expect, it, vi } from "vitest";
import { stubServer } from "../test/renderApp.tsx";
import { getJson, HttpError, orNotFound, sendFile, sendJson, UnreachableError } from "./http.ts";

const anything = { parse: (data: unknown) => data };
const title = {
  parse: (data: unknown) => {
    if (typeof data === "object" && data !== null && "title" in data) {
      return String(data.title);
    }
    throw new Error("No title");
  },
};

describe("getJson", () => {
  it("returns the answer after checking its shape", async () => {
    stubServer({ "/api/goals/g1": { title: "Run a half marathon" } });

    expect(await getJson("/api/goals/g1", title)).toBe("Run a half marathon");
  });

  it("fails when the answer has the wrong shape", async () => {
    stubServer({ "/api/goals/g1": { name: "Wrong" } });

    await expect(getJson("/api/goals/g1", title)).rejects.toThrow("No title");
  });

  it("fails with the status and the server's error when the answer isn't a success", async () => {
    stubServer();

    const error = await getJson("/api/goals/missing", anything).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404, code: "not_found", message: "Not found" });
  });

  it("says only the status when the error has no body to read", async () => {
    stubServer({ "/api/goals": 502 });

    const error = await getJson("/api/goals", anything).catch((e: unknown) => e);

    expect(error).toMatchObject({
      status: 502,
      code: undefined,
      message: "The server answered 502",
    });
  });

  it("fails as unreachable when no answer comes", async () => {
    stubServer({ "/api/goals": new TypeError("Failed to fetch") });

    await expect(getJson("/api/goals", anything)).rejects.toBeInstanceOf(UnreachableError);
  });

  it("fails as unreachable when the answer takes too long", async () => {
    // A timeout that has already run out, in place of waiting 8 seconds.
    const ranOut = AbortSignal.abort(new DOMException("Too slow", "TimeoutError"));
    vi.spyOn(AbortSignal, "timeout").mockReturnValue(ranOut);
    stubServer({ "/api/goals": () => new Promise(() => {}) });

    await expect(getJson("/api/goals", anything)).rejects.toBeInstanceOf(UnreachableError);
    vi.restoreAllMocks();
  });

  it("passes a cancelled request on as it is, whatever the reason given", async () => {
    stubServer({ "/api/goals": () => new Promise(() => {}) });
    const controller = new AbortController();

    const result = getJson("/api/goals", anything, controller.signal).catch((e: unknown) => e);
    controller.abort(new Error("Left the screen"));

    const error = await result;
    expect(error).not.toBeInstanceOf(UnreachableError);
    expect(error).toMatchObject({ message: "Left the screen" });
  });
});

describe("sendJson", () => {
  it("sends the body as JSON", async () => {
    const server = stubServer({ "POST /api/goals": { title: "Read more" } });

    await sendJson("/api/goals", title, { method: "POST", body: { title: "Read more" } });

    expect(server.requests).toEqual([
      { method: "POST", path: "/api/goals", search: "", body: { title: "Read more" } },
    ]);
    expect(server.fetchStub).toHaveBeenCalledWith(
      "/api/goals",
      expect.objectContaining({
        headers: expect.objectContaining({ "Content-Type": "application/json" }),
      }),
    );
  });

  it("gives undefined for an answer with no body", async () => {
    stubServer({ "DELETE /api/goals/g1": 204 });

    expect(await sendJson("/api/goals/g1", anything, { method: "DELETE" })).toBeUndefined();
  });
});

describe("sendFile", () => {
  it("sends the bytes as they are, with their type and a time limit of their own", async () => {
    const timeout = vi.spyOn(AbortSignal, "timeout");
    const server = stubServer({ "POST /api/transcriptions": { title: "Read more" } });
    const body = new Uint8Array([1, 2, 3]);

    const answer = await sendFile("/api/transcriptions", title, {
      body,
      type: "audio/wav",
      timeoutMs: 150_000,
    });

    expect(answer).toBe("Read more");
    expect(server.fetchStub).toHaveBeenCalledWith(
      "/api/transcriptions",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ "Content-Type": "audio/wav" }),
        body,
      }),
    );
    expect(timeout.mock.calls).toEqual([[150_000]]);
    vi.restoreAllMocks();
  });
});

describe("orNotFound", () => {
  it("turns the server's 404 into the router's not found", async () => {
    stubServer();

    const error = await orNotFound(getJson("/api/goals/missing", anything)).catch(
      (e: unknown) => e,
    );

    expect(isNotFound(error)).toBe(true);
  });

  it("leaves other failures as they are", async () => {
    stubServer({ "/api/goals/g1": new Response(null, { status: 500 }) });

    await expect(orNotFound(getJson("/api/goals/g1", anything))).rejects.toBeInstanceOf(HttpError);
  });

  it("passes a success through", async () => {
    stubServer({ "/api/goals/g1": { title: "Read more" } });

    expect(await orNotFound(getJson("/api/goals/g1", title))).toBe("Read more");
  });
});
