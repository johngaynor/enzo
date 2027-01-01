import { existsSync } from "node:fs";
import { sep } from "node:path";
import fastifyStatic from "@fastify/static";
import { serializerCompiler, validatorCompiler } from "@fastify/type-provider-zod";
import Fastify, { type FastifyInstance, type FastifyServerOptions } from "fastify";
import { closeDatabase, type Db } from "./db/open.ts";
import { notFoundError, setErrorHandling } from "./errorHandler.ts";
import { addHostCheck, LOCAL_HOSTS } from "./hostCheck.ts";
import { healthRoutes } from "./routes/health.ts";

export type AppOptions = {
  /** The database, already opened and migrated. The app closes it when it closes. */
  db: Db;
  /** The clock. Tests pass their own, so they never depend on the real time. */
  now?: () => Date;
  /** The host names a request may be addressed to. This computer's names when left out. */
  allowedHosts?: readonly string[];
  /** The built web app to serve. Left out in tests and in development. */
  webRoot?: string;
  /** Fastify's logger setting. Off when left out, which is what tests want. */
  logger?: FastifyServerOptions["logger"];
};

/** Builds the whole server and returns it without listening. */
export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { db } = options;
  const now = options.now ?? (() => new Date());
  const app = Fastify({ logger: options.logger ?? false });

  // What applies to every route is set here, on the root, before any route.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  setErrorHandling(app);
  addHostCheck(app, options.allowedHosts ?? LOCAL_HOSTS);
  // JSON bodies only. A page on another site can send plain text without asking first.
  app.removeContentTypeParser("text/plain");
  app.addHook("onClose", async () => closeDatabase(db));

  // The API. Add each new route file to this list.
  await app.register(healthRoutes, { prefix: "/api/health", db, now });

  // The built web app, when there is one.
  const webRoot = options.webRoot && existsSync(options.webRoot) ? options.webRoot : undefined;
  if (webRoot) {
    await app.register(fastifyStatic, {
      root: webRoot,
      cacheControl: false,
      setHeaders: (reply, path) => {
        // Vite puts a hash in the names under assets/, so those never change.
        const hashed = path.includes(`${sep}assets${sep}`);
        reply.header("cache-control", hashed ? "public, max-age=31536000, immutable" : "no-cache");
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const isPage = request.method === "GET" || request.method === "HEAD";
    const isApi = request.url === "/api" || request.url.startsWith("/api/");
    if (webRoot && isPage && !isApi) {
      // The web app routes in the browser, so any other page gets its index.
      return reply.sendFile("index.html");
    }
    return reply.code(404).send(notFoundError());
  });

  return app;
}
