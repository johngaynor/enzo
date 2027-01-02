import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorSchema } from "@enzo/shared";
import type { FastifyPluginAsyncZod } from "@fastify/type-provider-zod";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineChatTool } from "./ai/tools/tool.ts";
import { ConflictError, NotFoundError } from "./domain/errors.ts";
import { buildTestApp } from "./testApp.ts";

/** Made-up routes that exercise what every real route relies on. */
const probeRoutes: FastifyPluginAsyncZod = async (app) => {
  const Note = z.object({ id: z.number(), title: z.string() });

  app.post(
    "/notes",
    { schema: { body: z.object({ title: z.string().min(1) }), response: { 201: Note } } },
    async (request, reply) => {
      reply.code(201);
      // `secret` isn't in the response schema, so it must not be sent.
      return { id: 1, title: request.body.title, secret: "hidden" };
    },
  );
  app.get(
    "/notes/:id",
    { schema: { params: z.object({ id: z.coerce.number().int() }), response: { 200: Note } } },
    async (request) => {
      if (request.params.id === 404) {
        throw new NotFoundError("There is no note with that number.");
      }
      if (request.params.id === 409) {
        throw new ConflictError("That day is frozen.", "day_frozen");
      }
      return { id: request.params.id, title: "A note" };
    },
  );
  app.delete("/notes/:id", { schema: { response: { 204: z.undefined() } } }, async (_, reply) => {
    reply.code(204);
  });
  app.get("/wrong-shape", { schema: { response: { 200: Note } } }, async () => {
    return { id: "not a number" } as never;
  });
  app.get("/surprise", async () => {
    throw new Error("SQLITE_ERROR: no such column secret_column");
  });
};

async function buildProbeApp() {
  const { app, db } = await buildTestApp();
  await app.register(probeRoutes, { prefix: "/api/probe" });
  return { app, db };
}

describe("buildApp", () => {
  it("doesn't build a server whose chat has a tool that writes", async () => {
    const writer = defineChatTool({
      name: "delete_goal",
      description: "Deletes a goal.",
      access: "write",
      data: "plans",
      input: z.strictObject({}),
      status: () => "Deleting",
      run: () => ({ text: "Gone", source: "your goals" }),
    });

    await expect(buildTestApp({ tools: [writer] })).rejects.toThrow("delete_goal");
  });
});

describe("GET /api/health", () => {
  it("says the server is up and which day it is", async () => {
    const { app } = await buildTestApp({ now: () => new Date(2027, 2, 10, 9, 0) });
    const response = await app.inject({ method: "GET", url: "/api/health" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ ok: true, today: "2027-03-10", todayIsOpen: true });
    await app.close();
  });

  it("closes the database when the app closes", async () => {
    const { app, db } = await buildTestApp();
    await app.close();
    expect(db.$client.open).toBe(false);
  });
});

describe("what every route relies on", () => {
  it("accepts good input and sends only what the response schema names", async () => {
    const { app } = await buildProbeApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/probe/notes",
      payload: { title: "Call the plumber" },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toEqual({ id: 1, title: "Call the plumber" });
    await app.close();
  });

  it("answers 400 with the issues when input fails its schema", async () => {
    const { app } = await buildProbeApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/probe/notes",
      payload: { title: "" },
    });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.[0]?.path).toBe("/title");
    await app.close();
  });

  it("reads numbers out of the path, and refuses what isn't one", async () => {
    const { app } = await buildProbeApp();
    const good = await app.inject({ method: "GET", url: "/api/probe/notes/7" });
    const bad = await app.inject({ method: "GET", url: "/api/probe/notes/seven" });

    expect(good.json()).toEqual({ id: 7, title: "A note" });
    expect(bad.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(bad.json()).code).toBe("invalid_input");
    await app.close();
  });

  it("sends an error raised on purpose with its own status, code and message", async () => {
    const { app } = await buildProbeApp();
    const missing = await app.inject({ method: "GET", url: "/api/probe/notes/404" });
    const frozen = await app.inject({ method: "GET", url: "/api/probe/notes/409" });

    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({
      error: "There is no note with that number.",
      code: "not_found",
    });
    expect(frozen.statusCode).toBe(409);
    expect(frozen.json()).toEqual({ error: "That day is frozen.", code: "day_frozen" });
    await app.close();
  });

  it("answers 204 with no body", async () => {
    const { app } = await buildProbeApp();
    const response = await app.inject({ method: "DELETE", url: "/api/probe/notes/7" });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    await app.close();
  });

  it("hides the details of an unexpected error", async () => {
    const { app } = await buildProbeApp();
    const response = await app.inject({ method: "GET", url: "/api/probe/surprise" });

    expect(response.statusCode).toBe(500);
    expect(response.json()).toEqual({
      error: "Something went wrong on the server.",
      code: "internal",
    });
    expect(response.body).not.toContain("SQLITE");
    await app.close();
  });

  it("answers 500 when a handler returns the wrong shape", async () => {
    const { app } = await buildProbeApp();
    const response = await app.inject({ method: "GET", url: "/api/probe/wrong-shape" });

    expect(response.statusCode).toBe(500);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("internal");
    await app.close();
  });

  it("answers a URL that can't be read with 400 in the error shape", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/%zz" });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("bad_request");
    expect(response.body).not.toContain("%zz");
    await app.close();
  });

  it("hides the message of another library's error, even one with a status below 500", async () => {
    const { app } = await buildTestApp();
    app.get("/api/library-error", async () => {
      throw Object.assign(new Error("made-up detail from a library"), { statusCode: 409 });
    });
    const response = await app.inject({ method: "GET", url: "/api/library-error" });

    expect(response.statusCode).toBe(500);
    expect(response.body).not.toContain("made-up detail");
    await app.close();
  });

  it("tells the browser never to show Enzo inside another site's frame", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/health" });

    expect(response.headers["content-security-policy"]).toBe("frame-ancestors 'none'");
    expect(response.headers["x-frame-options"]).toBe("DENY");
    expect(response.headers["x-content-type-options"]).toBe("nosniff");
    await app.close();
  });

  it("answers an unknown /api path with 404 in the error shape", async () => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/nothing-here" });

    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("not_found");
    await app.close();
  });
});

describe("bodies", () => {
  it("refuses a body that isn't JSON", async () => {
    const { app } = await buildProbeApp();
    for (const contentType of ["text/plain", "application/x-www-form-urlencoded"]) {
      const response = await app.inject({
        method: "POST",
        url: "/api/probe/notes",
        headers: { "content-type": contentType },
        payload: '{"title":"Sent from another site"}',
      });
      expect(response.statusCode).toBe(415);
      expect(ApiErrorSchema.parse(response.json()).code).toBe("bad_request");
    }
    await app.close();
  });

  it("refuses JSON that can't be read", async () => {
    const { app } = await buildProbeApp();
    const response = await app.inject({
      method: "POST",
      url: "/api/probe/notes",
      headers: { "content-type": "application/json" },
      payload: '{"title":',
    });

    expect(response.statusCode).toBe(400);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("bad_request");
    await app.close();
  });
});

describe("serving the web app", () => {
  function makeWebRoot(under = ""): string {
    const root = join(mkdtempSync(join(tmpdir(), "enzo-web-")), under, "dist");
    mkdirSync(join(root, "assets"), { recursive: true });
    writeFileSync(join(root, "index.html"), "<!doctype html><title>Enzo</title>");
    writeFileSync(join(root, "assets", "app-abc123.js"), "console.log('made up');");
    return root;
  }

  it("sends the index for a page the browser routes, and never caches it", async () => {
    const { app } = await buildTestApp({ webRoot: makeWebRoot() });
    for (const url of ["/", "/goals/12"]) {
      const response = await app.inject({ method: "GET", url });
      expect(response.statusCode).toBe(200);
      expect(response.body).toContain("<title>Enzo</title>");
      expect(response.headers["cache-control"]).toBe("no-cache");
    }
    await app.close();
  });

  it("lets the browser keep hashed files for a year", async () => {
    const { app } = await buildTestApp({ webRoot: makeWebRoot() });
    const response = await app.inject({ method: "GET", url: "/assets/app-abc123.js" });

    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("public, max-age=31536000, immutable");
    await app.close();
  });

  it("never sends the index for an /api path, a write, or a missing file", async () => {
    const { app } = await buildTestApp({ webRoot: makeWebRoot() });
    const requests = [
      { method: "GET", url: "/api/nothing-here" },
      { method: "GET", url: "/api?page=1" },
      { method: "POST", url: "/goals/12" },
      { method: "GET", url: "/assets/old-build-abc123.js" },
      { method: "GET", url: "/missing.png" },
    ] as const;
    for (const request of requests) {
      const response = await app.inject(request);
      expect(response.statusCode, request.url).toBe(404);
      expect(ApiErrorSchema.parse(response.json()).code).toBe("not_found");
      expect(response.headers["cache-control"]).toBeUndefined();
    }
    await app.close();
  });

  it("still never caches the index when the repo sits under a folder named assets", async () => {
    const { app } = await buildTestApp({ webRoot: makeWebRoot(join("assets", "enzo")) });
    const response = await app.inject({ method: "GET", url: "/" });

    expect(response.headers["cache-control"]).toBe("no-cache");
    await app.close();
  });

  it("checks the host for files and pages too", async () => {
    const { app } = await buildTestApp({ webRoot: makeWebRoot() });
    for (const url of ["/", "/goals/12", "/assets/app-abc123.js"]) {
      const response = await app.inject({ method: "GET", url, headers: { host: "evil.example" } });
      expect(response.statusCode, url).toBe(403);
    }
    await app.close();
  });

  it("is the API alone when the folder has no index.html", async () => {
    const empty = mkdtempSync(join(tmpdir(), "enzo-web-"));
    const { app } = await buildTestApp({ webRoot: empty });
    const response = await app.inject({ method: "GET", url: "/" });

    expect(response.statusCode).toBe(404);
    expect(ApiErrorSchema.parse(response.json()).code).toBe("not_found");
    await app.close();
  });
});
