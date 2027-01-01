import { existsSync } from "node:fs";
import { dayOf, isDayOpen } from "@enzo/shared";
import fastifyStatic from "@fastify/static";
import Fastify, { type FastifyInstance } from "fastify";

export type AppOptions = {
  /** The built web app to serve. Left out in tests and in development. */
  webRoot?: string;
  /** The clock. Tests pass their own, so they never depend on the real time. */
  now?: () => Date;
};

export async function buildApp(options: AppOptions = {}): Promise<FastifyInstance> {
  const now = options.now ?? (() => new Date());
  const app = Fastify();

  app.get("/api/health", async () => {
    const moment = now();
    const today = dayOf(moment);
    return { ok: true, today, todayIsOpen: isDayOpen(today, moment) };
  });

  if (options.webRoot && existsSync(options.webRoot)) {
    await app.register(fastifyStatic, { root: options.webRoot });
    // The web app routes in the browser, so any other page gets its index.
    app.setNotFoundHandler((request, reply) => {
      if (request.url.startsWith("/api/")) {
        return reply.code(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
