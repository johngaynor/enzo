# Enzo's web app

Rules for building `apps/web`. They add to the root `CLAUDE.md` and to `packages/ui/RULES.md`. The research behind them, with sources, is in [`docs/tanstack-research.md`](docs/tanstack-research.md).

The web app uses TanStack Router and TanStack Query in the existing Vite app, without TanStack Start. John chose this on January 1, 2027. The foundation is in place: the router, the query cache, the fetch helper and the test helper. `routes/index.tsx`, `api/tasks.ts` and `screens/TodayScreen.test.tsx` show the pattern to copy. Every address has its route and its screen already.

## The shape of the app

The web app is a client-only single-page app. Fastify is Enzo's only server. The browser loads static files, then talks to `/api` over HTTP.

- **No server code in `apps/web`.** No server functions, no server routes, no SSR. A rule or a write belongs in `apps/server`.
- **Loaders run in the browser.** They may use `fetch`, and never a secret, the file system or the database.
- **TanStack Router** owns the URL, navigation and when data loads. **TanStack Query** owns server data and its cache. React state holds only what is neither: an open dialog, a draft in a text field.
- **No state library.** Don't copy server data into `useState`, a context or a store. Read it from Query where it's used.
- **The one exception is the live conversation of the Chat screen,** in `api/chat.ts`: the last one that John asked in since the page was loaded. An answer arrives in pieces, which a query or a mutation can't hold, and it goes on while John is on another screen or reads another conversation. So `createChat` keeps it outside React, as `createConnection` does for the connection. It reaches the screen through router context and `useChat()`, and a reload forgets it. It also holds the id of the conversation that was open last, for the link in the navigation.
- **Every other conversation comes from Query,** with `conversationQueries` in `api/conversations.ts`. At the live one's address, the server's copy shows once it has a later turn, such as one asked on the other device. An answer that failed or was stopped here gives way to the server's once that is finished, also that of an earlier try, and the screen reads the copy every 2 seconds until the server has saved what became of each such answer. At `/chat` only a conversation that was begun there shows, until it has its address. The chat marks these queries as out of date when a question is saved and when an answer ends, and this month's cost, `chatCostQueries` in `api/chatCost.ts`, when an answer ends.
- **What became of a proposed change comes from the server's copy, also in the live conversation.** A live turn shows its own changes until the copy has them as confirmed, cancelled or undone. Only a confirmed change with `canUndo` has the Undo button. The next question cancels those that still wait, here once the server has saved it, and the chat then reads the copy again, since John may have confirmed them on the other device. The hooks in `api/chatChanges.ts` send John's answer and read the conversation and the list again, and a confirm or an undo also reads again what a task write changes.

## Files

```text
apps/web/src/
  main.tsx           starts the look, makes the QueryClient and the router, then renders
  App.tsx            the router's screens, and over them the opening while the first one loads
  look.ts            this device's mode and density: reads, applies and saves them
  useNow.ts          the time, for a screen that changes with it while it is open
  useNewDay.ts       asks the server again when a day begins while a screen is open
  recorder.ts        the microphone: whether it may be asked for, a recording, and its samples
  wav.ts             turns samples into the bytes of a WAV file
  router.tsx         createAppRouter(context, history?), which tests call too
  routeTree.gen.ts   generated. Commit it, never edit it
  routes/            one file per URL, kept thin
    __root.tsx       renders screens/RootLayout.tsx, the navigation around every screen
  screens/           what each route renders, built from @enzo/ui
  api/               the fetch helper, the query client, and one file per resource
  test/              renderApp, renderWholeApp, stubServer, stubMicrophone, createEventStream and textOf, for tests
```

- **A route file exports only `Route`.** Anything else exported from it lands in the main bundle and breaks code splitting. The screen component lives in `screens/`.
- **Files that sit in `routes/` but aren't routes start with `-`,** such as `-helpers.ts`. The router skips them.
- **`routeTree.gen.ts` is committed,** because `just test` checks types before anything runs Vite. Exclude it from Biome. When you add, rename or remove a route file, run `npm run build --workspace @enzo/web` to regenerate it, and commit the result. Until you do, tests show the not found screen for the new address and the type check rejects its path. The pull request check fails if the committed file is out of date.
- **A test may sit beside a route file.** The router skips any file with `.test.` in its name.
- **Name route files flat with dots for one-off nesting** (`deliverables.$deliverableId.tsx`) and use a folder once a section has several routes (`goals/index.tsx` and `goals/$goalId.tsx`). Dynamic parts use `$name`.
- **A part of an address that may be missing is `{-$name}`,** as in `chat.{-$conversationId}.tsx`, which serves `/chat` and `/chat/7`. The screen stays mounted as the address goes from one to the other. Its `params` must let the part be `undefined` both ways. A link to the address without it passes `params={{ conversationId: undefined }}`, since a link otherwise keeps the part that is there now.

## Routes

- **Write route options in this order:** `validateSearch`, `loaderDeps`, `beforeLoad`, `loader`, then the components. Types flow from earlier options into later ones.
- **Never cast or annotate what the router infers.** If a type is wrong, the route definition is wrong.
- **Inside a route file, use `Route.useParams()`, `Route.useSearch()` and `Route.useLoaderData()`.** In `screens/`, use `getRouteApi("/goals/$goalId")` to get the same typed hooks. Don't import `Route` into another file.
- **A route names the navigation item that its screen belongs to,** with `staticData: { navigationItem: "goals" }`. `RootLayout` marks that item. The names are typed in `router.tsx`.
- **The router is registered once,** in `router.tsx`, with `declare module "@tanstack/react-router"`.
- **Router settings:** `defaultPreload: "intent"`, `defaultPreloadStaleTime: 0` (so Query decides what is fresh), and `scrollRestoration: true`.
- **Set `defaultPendingComponent`, `defaultErrorComponent` and `defaultNotFoundComponent` on the router,** each built from `@enzo/ui`. A route overrides one only when it needs something different.
- **A missing goal, deliverable or task shows the not found screen.** Wrap the loader's query in `orNotFound(...)` from `api/http.ts`, which turns the server's 404 into `notFound()`. Don't branch on it in the component.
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
      queryFn: ({ signal }) => getJson("/api/goals", z.array(GoalSchema), signal),
    }),
  detail: (goalId: number) =>
    queryOptions({
      queryKey: [...goalQueries.all(), "detail", goalId],
      queryFn: ({ signal }) => getJson(`/api/goals/${goalId}`, GoalDetailSchema, signal),
    }),
};
```

```tsx
// routes/goals/$goalId.tsx
export const Route = createFileRoute("/goals/$goalId")({
  params: {
    parse: ({ goalId }) => {
      const id = IdSchema.safeParse(Number(goalId));
      if (!id.success) {
        throw notFound();
      }
      return { goalId: id.data };
    },
    stringify: ({ goalId }) => ({ goalId: String(goalId) }),
  },
  staticData: { navigationItem: "goals" },
  loader: async ({ context, params }) => {
    await orNotFound(context.queryClient.query(goalQueries.detail(params.goalId)));
  },
  component: GoalScreen,
});
```

- **An id is a number, and an address holds text.** A route with an id in its path turns one into the other with `params`, as above, so loaders, screens and links all use the number. An address whose id isn't one shows the not found screen.
- **Every response is parsed with its Zod schema from `@enzo/shared`** inside the fetch helper, `getJson` or `sendJson` in `api/http.ts`. A failed answer throws `HttpError`. The web app never trusts a shape it hasn't checked, and never declares its own copy of one.
- **The loader makes sure the data is there. The component reads it with `useSuspenseQuery`** and the same options. The loader returns nothing, so there is one source of the data.
- **Use `queryClient.query(...)` in loaders.** `ensureQueryData`, `fetchQuery` and `prefetchQuery` are deprecated in Query 5.
- **A loader of a list adds `staleTime: "static"`,** so that a list the cache holds shows at once, and the screen then asks for it again if it is out of date. A loader of one item that can be deleted, as above, leaves it out. It then waits for the answer when the item is out of date, and a deleted one shows the not found screen and not its old copy.
- **Data a screen can show without is started and not awaited:** `void queryClient.query(options).catch(noop)`, then read with `useQuery`. Today's loader does wait for the work sessions and the stress check-ins, and catches the failure of each, since the rows of the clock and of Mentals stand first and would push the page down if they came later. So does the loader of Mentals with the contributors, which stand in the middle of its form.
- **`RootLayout` reads the settings on every screen,** to leave Work out of the navigation while the setting `show-work` is off, and Mentals while `show-mentals` is. Nothing waits for them there, so both show until they are read. The loader of a weekly or a monthly snapshot does wait for them, and catches their failure, so that its Work section never shows for a moment while `show-work` is off, nor the Stress section of a weekly one while `show-mentals` is.
- **Pass `signal` to `fetch`,** so a cancelled navigation cancels the request.
- **The `QueryClient` reaches routes through router context,** never a module import. `main.tsx` creates one, and each test creates its own.
- **The clock is in router context too,** as `now: () => Date`. A loader reads `context.now()`. A screen reads `getRouteApi("/goals/$goalId").useRouteContext({ select: (c) => c.now })`. One that must change with the time while it is open, such as at noon, uses `useNow()` instead, and its `look()` for a write that goes by the time, since the screen's own time can be a minute old. A screen that must show each new minute as it comes passes a shorter time to `useNow`, as Work does. So does the clock on Today, in a component of its own, so that the rest of Today doesn't render each second. Never call `new Date()` for the current time, so that tests can pass their own.
- **An answer counts as fresh for 10 seconds,** the default in `api/queryClient.ts`. It stops a screen asking twice for the same thing, and writes still refresh what they change.
- **A frozen snapshot never changes, so its queries use `staleTime: Infinity`.** A period in progress uses the default. The query of a week, month or quarter also has `gcTime: Infinity`, since the cache otherwise drops an answer that no screen has shown for 5 minutes.
- **`networkMode` is `"always"`.** Enzo talks to a machine on the home network, and the browser's "online" signal says nothing about whether that machine is reachable.
- **Nothing from `/api` is stored on the phone:** no persisted query cache, and no service worker caching of `/api`.
- **An endpoint that answers with no body, such as a 204, is parsed with `z.void()`.**

## When something fails

The fetch helper throws one of two errors, and the foundation already handles both. A screen doesn't catch either.

- **`UnreachableError`: no answer came,** or none within 8 seconds. A read is retried once. Then `RootLayout` hides the screen and its navigation, and shows the unreachable screen in its place, so nothing stale is visible. It looks for the server every 5 seconds. When the server is back it refreshes everything the screen holds, then shows it again. The screen stays mounted the whole time, so a draft and a failed write's state survive. A dialog shows over the whole page and isn't hidden with its screen, so open it only while `useReachable()` from `api/connection.ts` is true, as `GoalDialog` does.
- **`HttpError`: the server answered with an error.** It carries `status`, and from the error shape in `@enzo/shared`: `message` (the server's sentence for a person), `code` (what to branch on) and `issues` (what was wrong with the input, by field). A loader's failure shows the error screen.
- **A streamed answer has no time limit.** `sendForStream` in `api/http.ts` throws the same two errors, but the server sends nothing until the model does, which can take longer than 8 seconds. Only its `signal` ends the wait. The chat keeps each failure with its question, and marks the server unreachable itself, since no query does it there.
- **A recording's text may take 150 seconds.** `sendFile` in `api/http.ts` takes a time limit of its own, since the server gives a recording up to 60 seconds and transcribes one at a time.
- **A write's failure is the screen's to show,** beside what the user was doing, from the mutation's `error`. That includes a write that got no answer: once the server is back, the screen is there again with the failed write, and the user sends it again. By then `UnreachableError`'s own message is no longer true, and the write may have been saved, so the screen says that in its place.
- **Where several writes can wait at once, as on Today, the screen keeps each failure in its own state,** added from the hook's `onFailed`, and shows them all until the next write. The mutation's `error` is only that of the last write.
- **What a saved write of a task says, such as the toast after a move, comes from the hook's `onSaved`.** It gets the server's answer before the lists are read again, and runs for every write, also once John has left the screen. The callbacks of `mutate` don't.
- **A wrong shape or a bug in a screen shows the error screen** and is never retried.

## Changing data

```ts
// api/goals.ts
export function useCreateGoal() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewGoal) =>
      sendJson("/api/goals", GoalSchema, { method: "POST", body: input }),
    onSettled: () => queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
  });
}
```

- **Every write is a hook named `use<Verb><Thing>`,** defined beside its resource in `api/`, that wraps `useMutation`. It gets the query client from `useQueryClient()`.
- **After a write, invalidate by key prefix and return the promise,** as above. The mutation then stays pending until the screen is right.
- **A write also invalidates what it changes elsewhere.** Checking off a task changes its deliverable, its goal's progress and the current snapshots. A write of a work session or of the weekly target changes the current snapshots too, and doesn't wait for them, so that a slow one never holds the clock's button off. Neither does a write of a stress rating, which changes them too. When that write fails, the contributors are read again, since one of them may have been removed on the other device.
- **Checking off, reordering and moving a task, and changing a setting, update the cache first,** in `onMutate`: cancel the queries, keep the old value, set the new one, and put the old one back in `onError`.
- **A write that changes a list of tasks goes through `useTaskWrite` in `api/tasks.ts`,** which takes those steps. It sends the writes one at a time, in order, and reads the lists again after the last. A hook gives it `changes`: one `listChange` for each list that the write shows in, from the list's key and a function that gives the list with the write in it, in the shape that its own query holds. Moving a task changes two lists. So does checking one off on yesterday's list, since the list it is on now loses it. Checking off or reopening a task that has a deliverable also changes that deliverable's list. Deleting one gives no `changes`, since its row goes only once the server has answered. When a write fails, it takes back only that one, from each of its lists, and keeps the later ones that still wait.
- **Editing a task goes through `useTaskWrite` too, with no `changes`.** It takes its turn among the other writes, and the lists show it only once the server has saved it.
- **Adding something shows the pending item from the mutation's `variables`,** with no cache writes.
- **The server decides.** The web app never works out carry-over, freezing, progress or pace itself. It shows what `/api` returns.

## Screens

- **A screen is built only from `@enzo/ui` components,** with no `className`, inline style or CSS file in `apps/web`.
- **The look comes from one import,** `@enzo/ui/styles.css` in `main.tsx`, compiled by the `@tailwindcss/vite` plugin. Dark is the default, set by `class="dark"` on `<html>` in `index.html`. `look.ts` then applies the mode and density saved on this device. Change them only through its `saveMode` and `saveDensity`.
- **A screen takes its data through hooks and passes plain values to `ui` components.** `ui` components never see a query, a route or an Enzo type.
- **Chat's mic button is `screens/useDictation.ts`.** It shows only while the server can transcribe and the page may ask for the microphone. When it goes during a recording, as when John leaves the screen or the server can't be reached, the recording ends and nothing is sent. One that is being transcribed is given up only by leaving the screen. Otherwise its text still goes into the draft. The microphone is off whenever no recording runs.

## Tests

- **Test a screen with `renderApp({ path, answers, now })` from `src/test/renderApp.tsx`.** It renders the real router at an address, with its own cache, a fixed clock and a stubbed server. To move the clock partway through a test, pass `now` as a function that returns a `Date`.
- **`renderApp` shows no opening.** Only a test of the opening itself uses `renderWholeApp`, which takes the same options and renders `App`, as `main.tsx` does.
- **`answers` maps a request to made-up data** that matches the shared schemas. A key is a path, which answers a GET, or a method and a path such as `"POST /api/goals"`. Anything that isn't listed answers 404. Don't mock route files or Query.
- **An answer can also be** a number for a status with no body (`204`), a `Response` for an error with a body, an `Error` for no answer at all, or a function of the request. A promise that never settles is a server that never answers. Such a request fails at its time limit during its test, and never after it.
- **A test that records calls `stubMicrophone()`** from `src/test/microphone.ts`, since jsdom has no microphone, recorder or decoder. Only `browser/dictation.test.ts` runs the browser's own recorder and decoder, with a made-up microphone.
- **`renderApp` returns `server`.** Change `server.answers` partway through a test, such as after a POST, and assert on what was sent with `server.requests`.
- **Wait for loaders with `findBy...`,** and assert navigation on `router.state.location`.
- **Test query options and mutations as plain functions** where there's logic worth testing.
- **Test what only the built app can show, such as its icons, in `src/build.test.ts`.** It builds the app once, into a temporary folder, and runs in the `node` environment.

## Before writing router or query code

The TanStack packages ship versioned guides for coding agents inside `node_modules`. Read the one that matches the job, since these APIs change between minor versions:

- `node_modules/@tanstack/router-core/skills/router-core/` for data loading, search params, navigation, code splitting, type safety, and not-found and errors
- `node_modules/@tanstack/react-router/skills/compositions/router-query/` for Router with Query
- `node_modules/@tanstack/router-plugin/skills/router-plugin/` for the Vite plugin

Ignore their SSR, server function and sign-in sections. Enzo has none of those.
