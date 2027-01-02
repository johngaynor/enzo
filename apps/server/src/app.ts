import { existsSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";
import fastifyStatic from "@fastify/static";
import { serializerCompiler, validatorCompiler } from "@fastify/type-provider-zod";
import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyServerOptions,
} from "fastify";
import type { ModelInUse } from "./ai/model/choose.ts";
import { createTools } from "./ai/tools/index.ts";
import type { ChatTool } from "./ai/tools/tool.ts";
import { closeDatabase, type Db } from "./db/open.ts";
import type { ModelPrices } from "./domain/chatCost.ts";
import type { LocalModel } from "./domain/chatModel.ts";
import { badUrlError, notFoundError, setErrorHandling } from "./errorHandler.ts";
import { addHostCheck, LOCAL_HOSTS } from "./hostCheck.ts";
import { backupRoutes } from "./routes/backups.ts";
import { chatRoutes } from "./routes/chat.ts";
import { chatChangeRoutes } from "./routes/chatChanges.ts";
import { conversationRoutes } from "./routes/conversations.ts";
import { dayRoutes } from "./routes/days.ts";
import { deliverableRoutes } from "./routes/deliverables.ts";
import { exportRoutes } from "./routes/export.ts";
import { goalRoutes } from "./routes/goals.ts";
import { healthRoutes } from "./routes/health.ts";
import { hoursTargetRoutes } from "./routes/hoursTarget.ts";
import { settingRoutes } from "./routes/settings.ts";
import { snapshotRoutes } from "./routes/snapshots.ts";
import { stressContributorRoutes } from "./routes/stressContributors.ts";
import { stressRatingRoutes } from "./routes/stressRatings.ts";
import { taskRoutes } from "./routes/tasks.ts";
import { transcriptionRoutes } from "./routes/transcriptions.ts";
import { workSessionRoutes } from "./routes/workSessions.ts";
import { createTranscriber, type WhisperOptions } from "./speech/transcribe.ts";

export type AppOptions = {
  /** The database, already opened and migrated. The app closes it when it closes. */
  db: Db;
  /** The clock. Tests pass their own, so they never depend on the real time. */
  now: () => Date;
  /** The folder that holds the nightly copies of the database. It need not exist yet. */
  backupDir: string;
  /**
   * Gives the model that answers the chat and how its key is, as they are now. It is
   * asked again for each question and each status, so a saved key or a new pick needs no restart.
   */
  modelInUse: ModelInUse;
  /** The id of the model that answers until John picks one in Settings. `modelInUse` goes by it too. */
  configuredModel: string;
  /** The model on this Mac, which John can pick too. `modelInUse` goes by it as well. */
  localModel: LocalModel | undefined;
  /** The file that a saved key goes to, as a full path. `modelInUse` reads it. */
  keyFile: string;
  /** What each of Anthropic's models costs, by its id. */
  prices: ModelPrices;
  /** Where whisper.cpp and its model are, and what starts it. Without both paths nothing is transcribed. */
  whisper: WhisperOptions;
  /** What the model may call, before `toolsFor` picks from it. Every tool the chat has when left out. */
  tools?: readonly ChatTool[];
  /** The host names a request may be addressed to. This computer's names when left out. */
  allowedHosts?: readonly string[];
  /** The folder of the built web app. Left out in tests, and ignored if it has no index.html. */
  webRoot?: string;
  /** Fastify's logger setting. Off when left out, which is what tests want. */
  logger?: FastifyServerOptions["logger"];
};

const NO_CACHE = "no-cache";
const A_YEAR = "public, max-age=31536000, immutable";

/** Builds the whole server and returns it without listening. */
export async function buildApp(options: AppOptions): Promise<FastifyInstance> {
  const { db, now, backupDir, modelInUse, keyFile, prices } = options;
  const { configuredModel, localModel } = options;
  const app = Fastify({
    logger: options.logger ?? false,
    // A connection left idle closes soon, so that stopping never waits long for one.
    keepAliveTimeout: 5_000,
    // A URL that can't be read is refused before any hook or handler runs.
    frameworkErrors: (_error, _request, reply) => {
      (reply as FastifyReply).code(400).send(badUrlError());
    },
  });

  // What applies to every route is set here, on the root, before any route.
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  setErrorHandling(app);
  addHostCheck(app, options.allowedHosts ?? LOCAL_HOSTS);
  // JSON bodies only. A page on another site can send plain text without asking first.
  app.removeContentTypeParser("text/plain");
  app.addHook("onSend", async (_request, reply) => {
    // No other site may show Enzo inside a frame and trick a click onto it.
    reply.header("content-security-policy", "frame-ancestors 'none'");
    reply.header("x-frame-options", "DENY");
    reply.header("x-content-type-options", "nosniff");
  });
  app.addHook("onClose", async () => closeDatabase(db));

  // The API. Add each new route file to this list.
  await app.register(healthRoutes, { prefix: "/api/health", db, now });
  await app.register(exportRoutes, { prefix: "/api/export", db, now });
  await app.register(goalRoutes, { prefix: "/api/goals", db, now });
  await app.register(deliverableRoutes, { prefix: "/api/deliverables", db, now });
  await app.register(taskRoutes, { prefix: "/api/tasks", db, now });
  await app.register(dayRoutes, { prefix: "/api/days", db, now });
  await app.register(workSessionRoutes, { prefix: "/api/work-sessions", db, now });
  await app.register(hoursTargetRoutes, { prefix: "/api/hours-target", db, now });
  await app.register(stressRatingRoutes, { prefix: "/api/stress-ratings", db, now });
  await app.register(stressContributorRoutes, { prefix: "/api/stress-contributors", db, now });
  await app.register(snapshotRoutes, { prefix: "/api/snapshots", db, now });
  await app.register(settingRoutes, { prefix: "/api/settings", db, configuredModel, localModel });
  await app.register(backupRoutes, { prefix: "/api/backups", backupDir });
  await app.register(conversationRoutes, { prefix: "/api/conversations", db });
  const tools = options.tools ?? createTools(db);
  const transcriber = createTranscriber(options.whisper);
  const canTranscribe = transcriber.isSetUp;
  const model = { modelInUse, configuredModel, localModel };
  const chat = { db, now, ...model, tools, keyFile, prices, canTranscribe };
  await app.register(chatRoutes, { prefix: "/api/chat", ...chat });
  await app.register(chatChangeRoutes, { prefix: "/api/chat/changes", db, now });
  await app.register(transcriptionRoutes, { prefix: "/api/transcriptions", transcriber });

  // The built web app, when there is one.
  const webRoot =
    options.webRoot && existsSync(join(options.webRoot, "index.html"))
      ? options.webRoot
      : undefined;
  if (webRoot) {
    await app.register(fastifyStatic, {
      root: webRoot,
      cacheControl: false,
      setHeaders: (reply, path) => {
        // Vite puts a hash in the names under assets/, so those files never change.
        const hashed = relative(webRoot, path).startsWith(`assets${sep}`);
        reply.header("cache-control", hashed ? A_YEAR : NO_CACHE);
      },
    });
  }

  app.setNotFoundHandler((request, reply) => {
    const path = request.url.split("?")[0] ?? "";
    const isRead = request.method === "GET" || request.method === "HEAD";
    const isApi = path === "/api" || path.startsWith("/api/");
    // A page has no file ending. A missing script or picture must be a 404,
    // or the browser would be handed the index in its place.
    const isPage = extname(path) === "" && !path.startsWith("/assets/");
    if (webRoot && isRead && !isApi && isPage) {
      // The web app routes in the browser, so any other page gets its index.
      return reply.header("cache-control", NO_CACHE).sendFile("index.html");
    }
    return reply.code(404).send(notFoundError());
  });

  return app;
}
