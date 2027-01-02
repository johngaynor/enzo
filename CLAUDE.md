# Enzo

Enzo is a personal planner and tracker for one person, John. It runs on his Mac Studio, and his phone connects to it. Version 1 has no AI. Version 2 adds a chat that calls a model provider.

## Layout

Apps are things that run. Packages are things they import.

```text
apps/
  web/        @enzo/web      the React app (Vite)
  server/     @enzo/server   the API, the database and the clock jobs (Node, Fastify, SQLite)
packages/
  ui/         @enzo/ui       the design system: tokens, components, gallery, RULES.md
  shared/     @enzo/shared   what web and server must agree on: types, input checks, date rules
browser/      tests of the built web app and the real server together, in headless Chromium. Not a workspace
scripts/      helpers for the justfile and the npm scripts
justfile      test, browser, changed, lint, format, dev, seed, ask-tests, gallery, build, start, agent-install, agent-remove, agent-check, update
```

Inside `apps/server/src`, as each is first needed: `routes/` for the API, `domain/` for rules such as carry-over and freezing as plain functions with no web or database code, `changes/` for what both an API route and a confirmed proposal of the chat write, `db/` for SQLite access and migrations, `jobs/` for anything that runs on the clock, `agent/` for what makes macOS run the server by itself, `seed/` for the made-up data that `just seed` puts in the development database, `speech/` for turning a recording into text with whisper.cpp on the Mac, and `ai/` for the chat: `chat.ts` is the loop, `tools/` holds what the model may call, `model/` holds one adapter per provider, and `askTests/` holds the questions that `just ask-tests` asks the real model. `agent/` is the macOS launch code and not the AI.

`ui` and `shared` have no build step. They export their TypeScript source, and the app that imports them compiles it.

## Import rules

Imports go one way, from apps down to packages. `just lint` enforces this.

- `web` imports `ui` and `shared`.
- `server` imports `shared`.
- `ui` imports nothing from Enzo. Its components take plain values and know nothing about goals, tasks or the server.
- `shared` imports nothing from Enzo, and uses neither React nor Node-only features.
- `web` and `server` never import each other. They talk over HTTP, using the shapes in `shared`.
- `browser/` imports `shared` and the server's `apps/server/src/testApp.ts`, and uses the rest through the page. Nothing imports `browser/`.

## Where a change goes

| Kind of change                                                             | Where it goes                                                                              |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| A new component, or a change to a colour or spacing value                  | `packages/ui`                                                                              |
| A new screen, or a change to how a screen is laid out                      | `apps/web`, built only from `ui` components                                                |
| A new field on a goal, deliverable or task                                 | The type in `packages/shared`, a migration in `apps/server`, then the screen in `apps/web` |
| A rule both sides need, such as "a day stays open until noon the next day" | `packages/shared`                                                                          |
| A rule only the server applies, such as carry-over or saving a snapshot    | `apps/server/src/domain`                                                                   |
| Anything that runs on the clock                                            | `apps/server/src/jobs`                                                                     |
| A new table, field, or state that a screen shows differently               | `apps/server/src/seed` too, in the same pull request                                       |

## Rules for every change

- **Every screen uses the design system and nothing else for its look.** No styling outside `packages/ui`. Read `packages/ui/RULES.md` before building a screen. Read `packages/ui/CLAUDE.md` before changing the design system.
- **The server may call the configured model provider, and only from `apps/server/src/ai/model/`.** Nothing else reaches outside. The web app loads no fonts, scripts or analytics from outside, and never calls a provider.
- **The chat changes data only after John confirms.** A chat tool with `access: "write"` hands back a proposed change and never writes. Only the confirm route applies one, through the same function as the API route for that change.
- **The chat has no knowledge of the Work area or of Mentals.** Stress is part of Mentals. Nothing in `apps/server/src/ai` may import the server's code for them: their domain rules, their queries and tables, or any route. `just lint` refuses it by name. So when a new Work or Mentals file doesn't start with `work`, `hoursTarget` or `stress`, or a new table doesn't start with `work`, `hours` or `stress`, add its name to both lists in `biome.json` in the same pull request.
- **No test calls a real model.** Tests use the scripted stand-in in `ai/model/`. Only `just ask-tests`, which John runs by hand, asks a real one.
- **No test runs the real whisper.cpp.** Tests pass a stand-in for what starts it, since the program and its model aren't on the machines that run the tests.
- **No API key in the repo, in a test, or in anything the browser receives.**
- **Test data is made up.** Never put real personal data, passwords, tokens or keys in the repo.
- **A change that adds a table, a field, or a new state that a screen shows differently extends the seed in the same pull request,** in `apps/server/src/seed`, so that `just seed` always gives data that shows it. A test fails when a table or a column is left empty, but not when a state is missing.
- **Enzo's data lives outside the repo.** Tests use a throwaway database of their own and never a fixed port, so that several cards can test at once. Test the server with `app.inject`, not a listening port. Only the tests in `browser/` listen, on a free port.
- **Tests pass their own clock.** Anything that depends on the time takes `now` as a value, so that midnight and noon can be tested.
- **No git hooks.** hive doesn't run them. Formatting and lint are checked by `just test` and by the pull request check.
- **Put a test beside the code it tests,** as `name.test.ts` or `name.test.tsx`. A test of the whole app in a real browser goes in `browser/`.

## Tests

`just test` installs the packages, checks formatting, lint rules and the import rules between packages, checks the types, and runs every test but those in `browser/`. A lint fault in any file fails it, whatever areas it is given. The test areas are `web`, `server`, `ui` and `shared`, one per package, as in `just test server shared`, and `browser`.

`just test browser` runs the browser tests too, and `just browser` runs them alone, with no lint or type check. Both first download Chromium unless it is there. The pull request check always runs them. Each goes through `withEnzo` in `browser/enzo.ts`, which starts a server and a page, sets the clock of both, and fails the test when the page asks for any other host. Its pages ask for reduced motion, so that no test waits for the opening's rev, unless a test passes `motion: true`. Keep them few: rules are tested in `domain` and screens through `renderApp`.

`hive test --changed` picks the areas through `just changed`: a change in a package runs its own area and the areas of what imports it, and a change to a root file such as `package.json` runs all that plain `just test` does. It picks `browser` only when files in `browser/` changed and no root file did. When you add a package, add it to `vitest.config.ts`, `scripts/changed.awk`, `biome.json` and this file together.
