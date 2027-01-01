import { describe, expect, it } from "vitest";
import { stubServer } from "../test/renderApp.tsx";
import { getJson, HttpError, sendJson } from "./http.ts";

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
    stubServer({});

    const error = await getJson("/api/goals/missing", anything).catch((e: unknown) => e);

    expect(error).toBeInstanceOf(HttpError);
    expect(error).toMatchObject({ status: 404, body: { error: "Not found", code: "not_found" } });
  });
});

describe("sendJson", () => {
  it("sends the body as JSON", async () => {
    const fetchStub = stubServer({ "/api/goals": { title: "Read more" } });

    await sendJson("/api/goals", title, { method: "POST", body: { title: "Read more" } });

    expect(fetchStub).toHaveBeenCalledWith(
      "/api/goals",
      expect.objectContaining({ method: "POST", body: '{"title":"Read more"}' }),
    );
  });

  it("accepts an answer with no body", async () => {
    stubServer({ "/api/goals/g1": new Response(null, { status: 204 }) });

    expect(await sendJson("/api/goals/g1", anything, { method: "DELETE" })).toBeUndefined();
  });
});
