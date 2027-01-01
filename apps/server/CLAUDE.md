# Enzo server

These are the rules for `apps/server`. They add to the root `CLAUDE.md` and don't repeat it. They come from research into Fastify practice, checked on January 1, 2027 against the versions below, and each practice was kept or dropped by asking whether it helps a local server for one person with no accounts. The sources are at the end.

## The stack

| Part             | Package                                               | Notes                                                                                                                                                                                                                                                                |
| ---------------- | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| HTTP             | `fastify` 5                                           | The server itself.                                                                                                                                                                                                                                                   |
| Input and output | `zod` 4 with `@fastify/type-provider-zod` 1           | The provider is the Fastify team's own package, and the one Fastify's docs name. It needs Zod 4.2 or later. Don't use the older `fastify-type-provider-zod`, which it was forked from. npm installs `@fastify/swagger` beside it as a peer. Leave that unregistered. |
| Database         | `better-sqlite3` with `drizzle-orm` and `drizzle-kit` | Use the stable Drizzle line. See "Database" for why not `node:sqlite` yet.                                                                                                                                                                                           |
| Shutdown         | `close-with-grace`                                    | Only in `index.ts`.                                                                                                                                                                                                                                                  |

All of these are installed. New packages are pinned to an exact version like the rest of the repo. Before adding one, check that Fastify or Node doesn't already do the job.

## What is already here

The foundation is built and tested. Use it, and copy its patterns.

| File                    | What it gives                                                                                                                       |
| ----------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `src/app.ts`            | `buildApp`, with the compilers, the error handler, the host check and the web app already set. Add each new route file to its list. |
| `src/errorHandler.ts`   | The one error handler and the 404 for `/api`.                                                                                       |
| `src/domain/errors.ts`  | `AppError`, `NotFoundError` and `ConflictError`. Throw these, or add a class beside them.                                           |
| `src/hostCheck.ts`      | The `Host` and `Origin` check.                                                                                                      |
| `src/config.ts`         | `readConfig`, the one check of the settings below.                                                                                  |
| `src/db/open.ts`        | `openDatabase`, `closeDatabase` and the `Db` type.                                                                                  |
| `src/db/schema.ts`      | The Drizzle schema. After changing it, run `npm run db:generate --workspace @enzo/server` and commit the new migration.             |
| `src/db/meta.ts`        | `getMeta` and `setMeta` on the `app_meta` table, where a job records how far it has got.                                            |
| `src/jobs/index.ts`     | The list of jobs, empty for now. Add each new job to it.                                                                            |
| `src/jobs/scheduler.ts` | `runJobs` and `startScheduler`.                                                                                                     |
| `src/routes/health.ts`  | The smallest real route. Copy its shape for a new route file.                                                                       |
| `src/testApp.ts`        | `buildTestApp` and `openTestDatabase`, for tests.                                                                                   |

The error shape, its codes and the health shape are in `packages/shared/src/api.ts`.

## Settings

`index.ts` reads these once. Every one has a default.

| Setting              | Default     | What it sets                                                                                               |
| -------------------- | ----------- | ---------------------------------------------------------------------------------------------------------- |
| `ENZO_HOST`          | `127.0.0.1` | The address to listen on.                                                                                  |
| `ENZO_PORT`          | `4317`      | The port.                                                                                                  |
| `ENZO_DATA_DIR`      | `~/.enzo`   | The folder that holds `enzo.db`. `npm run dev` uses `~/.enzo-dev`, so development never touches real data. |
| `ENZO_ALLOWED_HOSTS` | none        | More host names the server answers to, with commas between, such as the Mac Studio's private network name. |
| `ENZO_LOG_LEVEL`     | `info`      | How much the server logs.                                                                                  |

## Folders

```text
src/
  index.ts     the only file that reads the environment, listens on a port, or starts the clock
  app.ts       buildApp(options): builds the whole server and returns it without listening
  routes/      one file per resource, each a Fastify plugin: goals.ts, tasks.ts, ...
  domain/      rules as plain functions: no Fastify, no Drizzle, no clock of their own
  db/          the connection, the Drizzle schema, the queries, and migrations/
  jobs/        what runs on the clock, as plain functions that take `now` and the database
```

A request moves one way: a route checks the input, calls `domain` or `db`, and returns the result. `domain` never imports from `routes` or `db`. `db` never imports from `routes`. Only files in `db/` import Drizzle or `better-sqlite3`.

## Building the app

- **`buildApp` takes everything that varies as options:** the clock, the database, the allowed host names, the logger setting. It reads no environment variables and never calls `listen`. That is what lets every test build its own server.
- **`index.ts` stays small.** It reads and checks the environment once, opens the database, runs migrations, calls `buildApp`, starts the jobs, and listens. A bad setting stops the server at start with a clear message.
- **Pass dependencies down as plugin options, not as decorators.** `app.register(taskRoutes, { prefix: "/api/tasks", db, now })`. Options are typed without extending Fastify's types, and a test can pass its own. If something must be shared as a decorator later, wrap that plugin in `fastify-plugin`, give it a name, and read it with `getDecorator<T>()`.
- **Register route plugins by hand in `app.ts`,** in one list. Enzo has few enough that `@fastify/autoload` would only hide the list.
- **Plugins are scoped.** A hook, decorator or error handler set inside a plugin applies to that plugin and its children only. Anything meant for every route (the compilers, the error handler, the host check) is set on the root instance in `app.ts`, before the routes are registered.
- **Await every `register` and return the app.** Never add a route after the app is ready.

## Routes

- **Every route has a schema for what comes in and for what goes out.** Set `validatorCompiler` and `serializerCompiler` once on the root. Type each route file as `FastifyPluginAsyncZod`, so `request.body`, `request.params` and `request.query` are typed from the schema with no casts and no generics written by hand.
- **The schemas for goals, deliverables, tasks and snapshots live in `@enzo/shared`.** The server imports them and never redefines them. Shapes that only the server needs, such as `params`, can sit in the route file. `zod` must resolve to one copy for `shared` and `server`.
- **Always set `response`.** The response schema is what strips a column nobody meant to send, and a handler that returns the wrong shape fails in a test and not in the browser. A route with no body answers 204 with `z.undefined()`.
- **Path and query values arrive as text.** Use `z.coerce.number()` and the like in `params` and `querystring`. Bodies are JSON and need no coercion.
- **Handlers are short and `async`, and return the value.** Use `reply.code(201)` to change the status. Don't mix `return` and `reply.send()` in one handler. No rule about goals or days is written in a handler: it goes in `domain`, or in `shared` when the web app needs it too.
- **All API routes sit under `/api`,** named for the thing: `GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id`. An action that isn't a plain edit gets a verb under the thing, such as `POST /api/tasks/:id/complete`. Each operation is complete by itself and isn't shaped for one screen, because version 2 will call the same ones.
- **No route can change or delete a snapshot.** Don't add one.
- **Routes that need the time call the `now` they were given,** once per request, and pass the value down.

## Errors

- **One error handler, on the root, and one shape:** `{ error: "A sentence for a person", code: "not_found" }`, with `issues` added for input errors. Its schema lives in `@enzo/shared`, so the web app reads the same shape.
- **The handler sorts errors into three kinds.** Input that fails its schema (`hasZodFastifySchemaValidationErrors`) is a 400 with the list of issues. An error the server raised on purpose is sent with its own status and message. Everything else, including a response that fails its schema (`isResponseSerializationError`), is logged in full and sent as a plain 500. Fastify's default handler sends `error.message` as it is, which would show SQL text to the browser.
- **Raise errors on purpose with a small set of error classes** in `domain`, such as not found, conflict and day frozen, each carrying a `statusCode` and a `code`. Throw them. Don't build error replies by hand in handlers, and don't catch an error only to throw it again.
- **An unknown path under `/api` answers 404 in the same shape,** whether or not the web app is being served.

## Database

- **Use `better-sqlite3` with stable Drizzle for now.** `node:sqlite` would save a native package, but on Node 22 it is still marked as in development, and Drizzle supports it only in its 1.0 release candidates. Look again when Drizzle 1.0 is released and the Mac Studio runs a Node where `node:sqlite` is stable.
- **One connection for the whole server,** opened by one `openDatabase(path)` function in `db/`, which also sets these on every open:
  - `journal_mode = WAL`, so reads don't wait for writes.
  - `foreign_keys = ON`. SQLite leaves them off unless told each time.
  - `busy_timeout = 5000`, so a write waits for the nightly backup and doesn't fail.
  - `synchronous = FULL`. Most guides pick `NORMAL` for speed, which can lose the last writes in a power cut. Enzo writes a few rows a minute on a desktop computer, so it keeps the safe setting.
- **`better-sqlite3` is synchronous, and that is fine here.** End Drizzle queries with `.get()`, `.all()` or `.run()`. Queries take well under a millisecond at this size, so don't add worker threads or a pool.
- **Any change that touches more than one row or table runs in one `db.transaction(...)`.** The function passed to it must not be `async` and must not `await`, or the transaction commits before the work is done. Carry-over, freezing and saving a snapshot are each one transaction.
- **Queries are functions in `db/` that take the database as their first argument.** Routes and jobs call those functions and don't build queries themselves. Always pass values as parameters, which Drizzle does unless raw SQL is written with string joins.
- **The Drizzle schema is the server's own.** The types the web app sees come from the Zod schemas in `shared`, and the `response` schema on each route proves that a row fits them. Don't export Drizzle types out of `db/`.
- **Migrations are SQL files made by `drizzle-kit generate` and kept in the repo.** The server applies them with Drizzle's `migrate()` at start, before it listens. Never use `drizzle-kit push`, and never edit a migration that has been merged: add a new one. Read each generated file before committing it, because SQLite changes some columns by rebuilding the table.
- **Close the database in an `onClose` hook,** so a clean stop finishes writing the WAL file.
- **Back up with the driver's `backup()`,** never by copying the file, which can catch it halfway through a write.
- **The database path comes from the environment and points outside the repo.**

## Jobs

- **A job is a plain function:** `runCarryOver(db, now)`. It has no timers inside and is tested by calling it with a made-up `now`.
- **Every job is a catch-up.** It works out what is due as of `now`, and does all of it in order, one day or one period at a time. Running it twice changes nothing the second time. Starting the server after three days off and the stroke of midnight are then the same code.
- **One small scheduler in `jobs/` calls the jobs** once at start and then every minute. It needs no cron package. `index.ts` starts it after the app is ready and stops it on close. `buildApp` never starts it, so no test has a timer running.
- **A job that fails is logged and tried again on the next tick.** It must not stop the server.

## Safe without a sign-in

Enzo has no accounts, so the network is its lock. A web page open in the same browser can still send requests to a local server, so these rules matter even on `127.0.0.1`.

- **Listen on `127.0.0.1` unless `ENZO_HOST` says otherwise,** and only ever on a private network address. Never `0.0.0.0` on a network that others share.
- **Check the `Host` header on every request** in a root `onRequest` hook, against an exact list: `localhost`, `127.0.0.1`, and the names the Mac Studio is reached by. Refuse anything else with 403. This is what stops a DNS rebinding attack.
- **When a request carries an `Origin` header, it must match that same list exactly.** Compare whole host names, never with "starts with" or "contains".
- **Don't register `@fastify/cors`.** The web app is served from the same address as the API, so nothing needs it.
- **Accept JSON bodies only.** Remove Fastify's built-in `text/plain` parser, because a page on another site can send plain text without the browser asking first. Keep the default 1 MiB body limit.
- **Never build a file path from request input.**

## Logging and stopping

- **Use Fastify's logger, and `request.log` inside a request.** `index.ts` turns it on, and tests leave it off. No `console.log` outside `index.ts`.
- **Don't log request bodies.** They hold personal data. The default request log, with the method, path, status and time taken, is enough.
- **`index.ts` stops the server with `close-with-grace`,** which calls `app.close()` on a signal or an uncaught error. Fastify then lets requests in flight finish and runs the `onClose` hooks.

## Tests

- **Build a new app for each test with `buildTestApp()`,** which opens a throwaway database in memory and applies the real migrations. Never a mock of the database. A test that must reopen the file uses a temporary folder.
- **Test routes through `app.inject`,** and check the status and the JSON. Close the app at the end.
- **Test `domain` and `jobs` by calling the functions,** with no server at all. Most rules should be covered there, and route tests then check the wiring: a good request, a bad input, a missing row.
- **Pass `now` as a value.** Test midnight, noon, and a server that was off for several days.
- **Each new route gets at least one test that sends bad input** and checks for a 400 in the error shape.

## Left out on purpose

These are common Fastify advice that doesn't fit Enzo. Don't add them without John asking.

| Practice                                                     | Why not                                                                                                 |
| ------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Sign-in, JWT, sessions, roles                                | One person, and the network is the lock.                                                                |
| A reverse proxy, `trustProxy`, clustering, several instances | One process on one computer is the design. SQLite wants one writer.                                     |
| Rate limits, `@fastify/helmet`, CORS                         | No strangers can reach the server. The host check above covers the real risk.                           |
| Docker, Kubernetes probes, metrics                           | It starts with the Mac Studio. `/api/health` is enough.                                                 |
| Swagger and OpenAPI pages                                    | The Zod schemas in `shared` are the contract. The provider can make them later if version 2 wants them. |
| `@fastify/autoload`, `@fastify/sensible`, `env-schema`       | A short list by hand, a few error classes, and one Zod check of the environment do the same.            |
| Repository classes, a dependency container, a service layer  | Plain functions that take the database are enough.                                                      |
| Response caching, compression, Redis                         | Nothing is slow enough to need them.                                                                    |
| API versions in the path                                     | The web app and the server are released together.                                                       |

## Serving the web app

The web app is a plain Vite build with TanStack Router, and Fastify is the only server. It serves the built files, so there is one address to open.

- **`buildApp` takes the folder of built files as `webRoot`** and serves it with `@fastify/static`. Tests and development leave it out, and the server is then the API alone.
- **Keep all of it in one place in `app.ts`,** registered after the API routes.
- **The web app routes in the browser.** A `GET` for any path outside `/api` that isn't a file gets `index.html`. A path under `/api` never does: it gets the 404 in the error shape.
- **Send `index.html` with `Cache-Control: no-cache`,** so a new build shows up on the next load. Vite's files under `assets/` have a hash in their names and can be cached for a year.
- **In development the Vite server serves the web app and passes `/api` on to Fastify.** The browser still sees one address, so the host check holds and CORS stays off.
- **The server renders no pages** and knows nothing about the web app's routes.

## Sources

- Fastify 5.12 docs, which ship inside the package at `node_modules/fastify/docs`: Encapsulation, Plugins Guide, Type Providers, Validation and Serialization, Errors, Decorators, Server (`close`, `forceCloseConnections`, `return503OnClosing`), ContentTypeParser, Testing, Recommendations, Database.
- `@fastify/type-provider-zod`: <https://github.com/fastify/fastify-type-provider-zod>
- Fastify best practices by Matteo Collina, Fastify's lead maintainer: <https://tessl.io/registry/mcollina/fastify-best-practices>
- Drizzle with SQLite, and migrations: <https://orm.drizzle.team/docs/get-started-sqlite>, <https://orm.drizzle.team/docs/migrations>
- SQLite pragmas: <https://www.sqlite.org/pragma.html>, and SQLite in Node: <https://tessl.io/registry/tessl-labs/sqlite-node-best-practices>
- `node:sqlite` compared with `better-sqlite3`: <https://dev.to/fullstackschool/is-nodesqlite-ready-for-production-on-node-26-42mj>
- Local servers, CORS and DNS rebinding: <https://github.blog/security/localhost-dangers-cors-and-dns-rebinding/>

The route, error and database patterns above were also tried together in a scratch project with Fastify 5.12.10, `@fastify/type-provider-zod` 1.0.4, Zod 4.6, Drizzle 0.45 and `better-sqlite3` 13.
