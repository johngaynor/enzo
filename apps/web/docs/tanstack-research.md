# TanStack research for the web app

Researched on January 1, 2027. This is the reasoning and the sources behind `apps/web/CLAUDE.md`. The rules live there. This file explains them and records what was checked.

## 1. The decision: Start, or Router alone

**Decided: TanStack Router and TanStack Query in the existing Vite app, without TanStack Start.** John chose this on January 1, 2027, from the three options below.

### What Start is

TanStack Start is stable. Its first stable release was 1.169, and the latest on npm is `@tanstack/react-start` 1.170.3 (December 23, 2026). It requires Vite 8, which Enzo already uses.

Start is TanStack Router plus a server. Its own overview lists what it adds: full-document SSR, streaming, server routes, server functions, middleware, and a combined client and server build. Routing is "100%" TanStack Router. The same page says that if you're sure you won't need those features, Router alone may suit you better.

### Why those features don't fit Enzo

| Start adds           | Enzo's position                                                                        |
| -------------------- | -------------------------------------------------------------------------------------- |
| SSR and streaming    | One person on a home network. No search engines, no slow first visit to fix            |
| Server functions     | The PRD puts every operation in Fastify, so that version 2's AI can call the same ones |
| Server routes        | Fastify is the API                                                                     |
| Middleware, sessions | No sign-in                                                                             |
| A server build       | The PRD has one server on one address, and Fastify serves the web app                  |

### What the three options look like

**A. Router in the Vite app (chosen).** `vite build` writes `dist/index.html` and assets. Fastify serves that folder and returns `index.html` for any path that isn't `/api` or a file. Tried in a scratch project with Vite 8.4.6 and TypeScript 7.1.2: it builds, splits each route into its own chunk, and type-checks.

**B. Start in SPA mode.** Set `tanstackStart({ spa: { enabled: true } })`. Tried in a scratch project with Start 1.170.3:

- The build writes `dist/client/_shell.html` and assets, and there is no `index.html`. Fastify would serve `dist/client` and fall back to `_shell.html`.
- It also writes `dist/server/server.js`, about 93 kB, which Enzo would never run. This is a known open issue ([#5059](https://github.com/TanStack/router/issues/5059)). In that thread a Start maintainer says that for a pure SPA he recommends plain TanStack Router.
- `vite-plugin-pwa` doesn't produce its service worker in Start's production build ([#4988](https://github.com/TanStack/router/issues/4988), open, waiting on a fix in the plugin). There is a community workaround for SPA mode, which the maintainers call partial. People in the same thread report the plugin working normally with Router alone.
- Every file in the app becomes "isomorphic by default", and agents must keep in mind rules about server-only code that Enzo never uses.

**C. Full Start with SSR.** Start runs as its own Node server, through Nitro, or as a `fetch` handler inside another server. Either a second process runs beside Fastify, or Fastify hands page requests to Start's handler. This changes section 8.1 of the approved PRD and buys nothing Enzo needs today.

### What choosing A costs later

Little. Start uses the same `src/routes` files, the same `createFileRoute`, and the same loader and search param APIs. Moving to Start means swapping the Vite plugin, turning `router.tsx` into a `getRouter()` function, and adding `<html>`, `HeadContent` and `Scripts` to the root route.

### If Enzo moves to Start later

Most of `CLAUDE.md` stands. These change:

- `vite.config.ts` uses `tanstackStart()` from `@tanstack/react-start/plugin/vite`, placed before `react()`. `index.html` and `main.tsx` go away.
- `router.tsx` exports `getRouter()`, which returns a new router each call, and creates the `QueryClient` inside it.
- `__root.tsx` renders the whole document, with `HeadContent` in `<head>` and `Scripts` at the end of `<body>`.
- Use `@tanstack/react-router-ssr-query` and `setupRouterSsrQueryIntegration` to connect Query.
- Keep `verbatimModuleSyntax` off in `tsconfig`. Start's docs say it can leak server code into the client.
- In SPA mode, only the root route renders at build time. Its loader's result is baked into the shell, so it must not read live data.
- Server-only code goes in `*.server.ts` files or `createServerFn` handlers. Loaders run on both sides. Never read `process.env` at module level.
- The server function method is `.validator()`. It was `.inputValidator()` in the release candidate, and older posts still show that.

## 2. Findings behind the rules

### Routing

- File-based routing is the recommended form. It gives code splitting and generated types. The docs suggest mixing flat names (`goals.$goalId.tsx`) with folders, since neither alone fits every app.
- File names: `__root.tsx` is the root, `.` nests, `$` marks a param, a leading `_` makes a layout with no URL part, a leading `-` hides a file from the router, `(group)` folders organise without changing the URL.
- `autoCodeSplitting: true` in the Vite plugin splits each route's components out. Loaders stay in the main bundle on purpose, so hovering a link can preload data without fetching a chunk first.
- Exporting a component from a route file defeats the split. So does importing `Route` into another file, which is why `getRouteApi` exists.
- `routeTree.gen.ts` is generated by the Vite plugin during dev and build. The plugin's own guide says to commit it, never to repair it by hand, and to keep linters and formatters away from it.
- `__root.tsx` can't be code split. It always renders.

### Loading data

- Each navigation runs: match and parse params, `validateSearch`, then `beforeLoad` one route at a time from the top, then every matched `loader` at once.
- Router has its own small cache. Its defaults: `staleTime` 0, preloads fresh for 30 seconds, unused data dropped after 5 minutes, pending component after 1 second and then shown for at least 500 ms.
- With Query in charge of data, set `defaultPreloadStaleTime: 0`. Otherwise Router's 30 seconds hides Query's view of what is fresh.
- The current pattern is `queryClient.query({ ...options, staleTime: "static" })` in the loader and `useSuspenseQuery(options)` in the component. `"static"` means "use the cache if anything is there". The component's hook then refetches in the background if the data is stale.
- `ensureQueryData`, `fetchQuery` and `prefetchQuery` are marked deprecated in Query 5.109's types, with `query()` named as the replacement. Most posts and older answers still use them.
- Don't return the data from the loader when a hook reads it. The docs note it also saves TypeScript work.
- Router context is the recommended way to hand loaders what they need. `createRootRouteWithContext<T>()()` takes two calls. Hooks can't run in loaders.
- `queryOptions` ties a key to its fetch function and carries the type, so `getQueryData` and `setQueryData` are typed with no generics. Keeping keys and functions in one factory per resource is the maintainer's own advice.

### Search params

- Router treats search params as typed, validated state. Zod 4 schemas pass straight to `validateSearch`. `@tanstack/zod-adapter` is for Zod 3 only.
- Tried in the scratch project with Zod 4.6: `.catch(x)` alone still makes `search` required on every link to the route. `.default(x).catch(x)` makes it optional and keeps the output type exact.
- Update with a function so the other params survive. `stripSearchParams` can keep default values out of the URL, and `retainSearchParams` can carry a param across links.
- A `Date` doesn't survive the URL. Use strings.
- `select` on `useSearch` lets a component re-render for one param only.

### Mutations

- Two documented ways to update optimistically. Rendering from the mutation's `variables` is simpler and needs no rollback. Writing to the cache in `onMutate` suits a change shown in several places, and needs the cancel, snapshot and restore steps.
- Returning the `invalidateQueries` promise from `onSettled` keeps the mutation pending until the refetch lands.

### Errors and not found

- `errorComponent`'s `reset` only clears the boundary. `router.invalidate()` reruns the loaders.
- `notFound()` thrown in a loader renders the nearest `notFoundComponent`. Without one, the router shows a bare "Not Found".
- `useBlocker` holds a navigation while a form has unsaved changes, and can guard a reload too.

### Tests

- The docs test routes by rendering a real `RouterProvider`, with a memory history per test, and asserting on the DOM and on `router.state.location`.
- Today the `web` test area runs in Node and renders to a string. Router tests need a DOM, so the first routing card has to add a DOM environment and Testing Library to the `web` area.
- The examples in the official testing guides have mistakes, such as `vi.mock` inside test bodies. Follow the approach, not the snippets.

### Versions checked on npm

| Package                   | Latest  | Notes                                                |
| ------------------------- | ------- | ---------------------------------------------------- |
| `@tanstack/react-router`  | 1.172.1 | React 18 or 19                                       |
| `@tanstack/router-plugin` | 1.170.3 | Vite 6 or later                                      |
| `@tanstack/react-query`   | 5.109.0 |                                                      |
| `@tanstack/react-start`   | 1.170.3 | Vite 8 or later. Not used. Listed for the comparison |
| `zod`                     | 4.6.7   |                                                      |
| `vite-plugin-pwa`         | 2.0.0   | Lists Vite 8 as supported                            |

## 3. Advice left out on purpose

| Common advice                              | Why Enzo skips it                                                        |
| ------------------------------------------ | ------------------------------------------------------------------------ |
| Server functions for data access           | Fastify owns every operation                                             |
| Guard routes in `beforeLoad` for sign-in   | No sign-in                                                               |
| SSR, streaming and prerendering            | Nothing to gain for one person on a home network                         |
| The TanStack ESLint plugins                | Enzo lints with Biome. The rules they enforce are written in `CLAUDE.md` |
| A global store for app state               | Query holds server data and the URL holds view state                     |
| Persisting the query cache for offline use | The PRD says the app shows nothing stale when the server is unreachable  |
| Splitting loaders into their own chunks    | The docs warn against it                                                 |

## 4. My own judgement, not from a source

- **`screens/` and `api/` as folder names.** The docs don't prescribe a layout beyond `routes/`. Feature folders would work as well.
- **`networkMode: "always"`.** The docs describe the modes but not a home-network server. The default pauses requests when the browser thinks it's offline, which can be wrong when the Mac Studio is reachable.
- **Replacing every screen when the server can't be reached.** By default Query keeps the last good data on screen when a refetch fails. The PRD wants the app to say it can't reach the Mac Studio and show nothing stale, so the root layout swaps the screens out. This is Enzo's own design, not a TanStack pattern.
- **A 10 second default `staleTime`.** With the library's default of 0, a query that a loader starts and a screen then reads is fetched twice.
- **The clock in router context.** It follows the root rule that tests pass their own clock, using the router's documented way to inject dependencies.
- **Committing `routeTree.gen.ts`.** The plugin's guide says to. The reason given in `CLAUDE.md`, that types are checked before Vite runs, is specific to Enzo's `just test`.

## 5. Still open

- **Installing to the home screen.** A web manifest and icons are enough for the phone to install the app. A service worker is optional, and if one is added it must never cache `/api`. Not researched in depth here: service workers need HTTPS, so a plain `http://` address over the private network may not register one.
- **Forms.** Not researched. TanStack Form and React Hook Form both work with shadcn. Worth deciding with the design system.
- **Serving the built app.** Fastify needs a fallback to `index.html` for unknown paths outside `/api`. That rule belongs in `apps/server`.

## Sources

- [TanStack Start overview](https://tanstack.com/start/latest/docs/framework/react/overview)
- [Start: SPA mode](https://tanstack.com/start/latest/docs/framework/react/guide/spa-mode)
- [Start: selective SSR](https://tanstack.com/start/latest/docs/framework/react/guide/selective-ssr)
- [Start: execution model](https://tanstack.com/start/latest/docs/framework/react/guide/execution-model)
- [Start: server functions](https://tanstack.com/start/latest/docs/framework/react/guide/server-functions)
- [Start: hosting](https://tanstack.com/start/latest/docs/framework/react/guide/hosting)
- [Start: TanStack Query](https://tanstack.com/start/latest/docs/framework/react/guide/tanstack-query)
- [Start: build from scratch](https://tanstack.com/start/latest/docs/framework/react/build-from-scratch)
- [Start: migrate from the release candidate](https://tanstack.com/start/latest/docs/framework/react/migrate-from-release-candidate)
- [Issue 5059: SPA mode server build contains unnecessary SSR code](https://github.com/TanStack/router/issues/5059)
- [Issue 4988: vite-plugin-pwa incompatible with Start production builds](https://github.com/TanStack/router/issues/4988)
- [Router: installation with Vite](https://tanstack.com/router/latest/docs/installation/with-vite)
- [Router: file naming conventions](https://tanstack.com/router/latest/docs/framework/react/routing/file-naming-conventions)
- [Router: file-based routing](https://tanstack.com/router/latest/docs/framework/react/routing/file-based-routing)
- [Router: data loading](https://tanstack.com/router/latest/docs/framework/react/guide/data-loading)
- [Router: external data loading](https://tanstack.com/router/latest/docs/framework/react/guide/external-data-loading)
- [Router: router context](https://tanstack.com/router/latest/docs/framework/react/guide/router-context)
- [Router: search params](https://tanstack.com/router/latest/docs/framework/react/guide/search-params)
- [Router: code splitting](https://tanstack.com/router/latest/docs/framework/react/guide/code-splitting)
- [Router: type safety](https://tanstack.com/router/latest/docs/framework/react/guide/type-safety)
- [Router: render optimizations](https://tanstack.com/router/latest/docs/framework/react/guide/render-optimizations)
- [Router: not found errors](https://tanstack.com/router/latest/docs/framework/react/guide/not-found-errors)
- [Router: navigation blocking](https://tanstack.com/router/latest/docs/framework/react/guide/navigation-blocking)
- [Router: set up testing](https://tanstack.com/router/latest/docs/framework/react/how-to/setup-testing)
- [Router: test file-based routing](https://tanstack.com/router/latest/docs/framework/react/how-to/test-file-based-routing)
- [Query: QueryClient reference](https://tanstack.com/query/latest/docs/framework/react/reference/classes/QueryClient)
- [Query: important defaults](https://tanstack.com/query/latest/docs/framework/react/guides/important-defaults)
- [Query: optimistic updates](https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates)
- [Query: network mode](https://tanstack.com/query/latest/docs/framework/react/guides/network-mode)
- [TkDodo: The Query Options API](https://tkdodo.eu/blog/the-query-options-api)
- [TanStack Intent overview](https://tanstack.com/intent/latest/docs/overview)
- The guides shipped inside `@tanstack/router-core`, `@tanstack/react-router`, `@tanstack/router-plugin` and `@tanstack/react-start` on npm, under each package's `skills/` folder
