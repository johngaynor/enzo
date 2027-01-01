# Enzo's web app

Rules for building `apps/web`. They add to the root `CLAUDE.md` and to `packages/ui/RULES.md`. The research behind them, with sources, is in [`docs/tanstack-research.md`](docs/tanstack-research.md).

The web app uses TanStack Router and TanStack Query in the existing Vite app, without TanStack Start. John chose this on January 1, 2027. The foundation is in place: the router, the query cache, the fetch helper and the test helper. `routes/index.tsx`, `api/health.ts` and `screens/TodayScreen.test.tsx` show the pattern to copy.

## The shape of the app

The web app is a client-only single-page app. Fastify is Enzo's only server. The browser loads static files, then talks to `/api` over HTTP.

- **No server code in `apps/web`.** No server functions, no server routes, no SSR. A rule or a write belongs in `apps/server`.
- **Loaders run in the browser.** They may use `fetch`, and never a secret, the file system or the database.
- **TanStack Router** owns the URL, navigation and when data loads. **TanStack Query** owns server data and its cache. React state holds only what is neither: an open dialog, a draft in a text field.
- **No state library.** Don't copy server data into `useState`, a context or a store. Read it from Query where it's used.

## Files

```text
apps/web/src/
  main.tsx           makes the QueryClient and the router, then renders
  router.tsx         createAppRouter(context, history?), which tests call too
  routeTree.gen.ts   generated. Commit it, never edit it
  routes/            one file per URL, kept thin
    __root.tsx       the page layout and navigation
  screens/           what each route renders, built from @enzo/ui
  api/               the fetch helper, the query client, and one file per resource
  test/              renderApp and stubServer, for tests
```

- **A route file exports only `Route`.** Anything else exported from it lands in the main bundle and breaks code splitting. The screen component lives in `screens/`.
- **Files that sit in `routes/` but aren't routes start with `-`,** such as `-helpers.ts`. The router skips them.
- **`routeTree.gen.ts` is committed,** because `just test` checks types before anything runs Vite. Exclude it from Biome. When routes change, run the dev server or a build to regenerate it, and commit the result.
- **Name route files flat with dots for one-off nesting** (`goals.$goalId.tsx`) and use a folder once a section has several routes. Dynamic parts use `$name`.

## Routes

- **Write route options in this order:** `validateSearch`, `loaderDeps`, `beforeLoad`, `loader`, then the components. Types flow from earlier options into later ones.
- **Never cast or annotate what the router infers.** If a type is wrong, the route definition is wrong.
- **Inside a route file, use `Route.useParams()`, `Route.useSearch()` and `Route.useLoaderData()`.** In `screens/`, use `getRouteApi("/goals/$goalId")` to get the same typed hooks. Don't import `Route` into another file.
- **The router is registered once,** in `router.tsx`, with `declare module "@tanstack/react-router"`.
- **Router settings:** `defaultPreload: "intent"`, `defaultPreloadStaleTime: 0` (so Query decides what is fresh), and `scrollRestoration: true`.
- **Set `defaultPendingComponent`, `defaultErrorComponent` and `defaultNotFoundComponent` on the router,** each built from `@enzo/ui`. A route overrides one only when it needs something different.
- **A missing goal, deliverable or task is a `throw notFound()` in the loader,** not a branch in the component.
- **An error screen's retry calls `router.invalidate()`,** and resets Query's error boundary. The `reset()` prop alone doesn't run the loader again.
- **Guard unsaved edits with `useBlocker`.**

## Links and navigation

- **Use `<Link>` for anything the user clicks to go somewhere.** `useNavigate` is for after something happens, such as a save.
- **Never build a path from a string.** Write `to="/goals/$goalId" params={{ goalId }}`.
- **Change search params with a function,** `search={(prev) => ({ ...prev, scale: "quarter" })}`, so the others survive.
- **A `@enzo/ui` component that should act as a link is wrapped in `apps/web` with `createLink`.** `packages/ui` never imports the router.

## State in the URL

What John would expect to survive a reload or a shared link lives in search params: the timeline's scale, which snapshot is open, a filter. Everything else is React state.

- **Every route with search params has a Zod schema in `validateSearch`.** Zod 4 schemas pass in directly, with no adapter.
- **Give every param `.default(x).catch(x)`.** A missing or broken value then falls back quietly, and links to the route don't have to pass it.
- **Days travel as day strings** such as `2027-03-10`, using the date rules in `@enzo/shared`. Never put a `Date` in the URL.
- **`loaderDeps` returns only the params the loader uses,** never the whole search object.

## Server data

One file per resource in `api/` holds its query options and its mutations. Keys and fetch functions live together.

```ts
// api/goals.ts
export const goalQueries = {
  all: () => ["goals"] as const,
  list: () =>
    queryOptions({
      queryKey: [...goalQueries.all(), "list"],
      queryFn: ({ signal }) => getJson("/api/goals", GoalList, signal),
    }),
  detail: (goalId: string) =>
    queryOptions({
      queryKey: [...goalQueries.all(), "detail", goalId],
      queryFn: ({ signal }) => getJson(`/api/goals/${goalId}`, Goal, signal),
    }),
};
```

```tsx
// routes/goals.$goalId.tsx
export const Route = createFileRoute("/goals/$goalId")({
  loader: async ({ context, params }) => {
    await context.queryClient.query({
      ...goalQueries.detail(params.goalId),
      staleTime: "static",
    });
  },
  component: GoalScreen,
});
```

- **Every response is parsed with its Zod schema from `@enzo/shared`** inside the fetch helper, `getJson` or `sendJson` in `api/http.ts`. A failed answer throws `HttpError`, which carries the status and the server's error body. The web app never trusts a shape it hasn't checked, and never declares its own copy of one.
- **The loader makes sure the data is there. The component reads it with `useSuspenseQuery`** and the same options. The loader returns nothing, so there is one source of the data.
- **Use `queryClient.query(...)` in loaders.** `ensureQueryData`, `fetchQuery` and `prefetchQuery` are deprecated in Query 5.
- **Data a screen can show without is started and not awaited:** `void queryClient.query(options).catch(noop)`, then read with `useQuery`.
- **Pass `signal` to `fetch`,** so a cancelled navigation cancels the request.
- **The `QueryClient` reaches routes through router context,** never a module import. `main.tsx` creates one, and each test creates its own.
- **The clock is in router context too,** as `now: () => Date`. Loaders and screens read it from there, and tests pass their own.
- **A frozen snapshot never changes, so its queries use `staleTime: Infinity`.** A period in progress uses the default.
- **Set `networkMode: "always"` as the default.** Enzo talks to a machine on the home network, and the browser's "online" signal says nothing about whether that machine is reachable.
- **Nothing from `/api` is stored on the phone:** no persisted query cache, and no service worker caching of `/api`. When the server can't be reached, the screen says so.

## Changing data

- **Every write is a `useMutation`** defined beside its resource in `api/`.
- **After a write, invalidate by key prefix and return the promise,** `onSettled: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() })`. The mutation then stays pending until the screen is right.
- **A write also invalidates what it changes elsewhere.** Checking off a task changes its deliverable, its goal's progress and the current snapshots.
- **Checking off, reordering and moving a task update the cache first,** in `onMutate`: cancel the queries, keep the old value, set the new one, and put the old one back in `onError`.
- **Adding something shows the pending item from the mutation's `variables`,** with no cache writes.
- **The server decides.** The web app never works out carry-over, freezing, progress or pace itself. It shows what `/api` returns.

## Screens

- **A screen is built only from `@enzo/ui` components,** with no `className`, inline style or CSS file in `apps/web`.
- **A screen takes its data through hooks and passes plain values to `ui` components.** `ui` components never see a query, a route or an Enzo type.

## Tests

- **Test a screen with `renderApp({ path, answers, now })` from `src/test/renderApp.tsx`.** It renders the real router at an address, with its own cache, a fixed clock and a stubbed server.
- **`answers` maps an `/api` path to made-up data** that matches the shared schemas. A path that isn't listed answers 404. Don't mock route files or Query.
- **Wait for loaders with `findBy...`,** and assert navigation on `router.state.location`.
- **Test query options and mutations as plain functions** where there's logic worth testing.

## Before writing router or query code

The TanStack packages ship versioned guides for coding agents inside `node_modules`. Read the one that matches the job, since these APIs change between minor versions:

- `node_modules/@tanstack/router-core/skills/router-core/` for data loading, search params, navigation, code splitting, type safety, and not-found and errors
- `node_modules/@tanstack/react-router/skills/compositions/router-query/` for Router with Query
- `node_modules/@tanstack/router-plugin/skills/router-plugin/` for the Vite plugin

Ignore their SSR, server function and sign-in sections. Enzo has none of those.
