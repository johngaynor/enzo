# Enzo

A personal planner and tracker: goals, the deliverables that achieve them, daily tasks, and frozen snapshots of how it's going. It runs on one Mac, and a phone connects to it.

## Commands

Enzo needs Node 22 or later and [`just`](https://github.com/casey/just).

| Command            | What it does                                                                                                               |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| `just test`        | Installs the packages, checks formatting, lint rules, the import rules between packages and the types, and runs every test |
| `just test server` | The same, but runs only the tests of one or more areas: `web`, `server`, `ui`, `shared`                                    |
| `just lint`        | Checks formatting, lint rules and the import rules between packages                                                        |
| `just format`      | Fixes what the linter can fix by itself                                                                                    |
| `just dev`         | Runs the server and the web app for development                                                                            |
| `just build`       | Builds the web app                                                                                                         |
| `just start`       | Runs the server, which also serves the built web app                                                                       |

The server listens on `127.0.0.1:4317`. Set `ENZO_HOST` and `ENZO_PORT` to change that. Enzo has no sign-in, so only ever set the host to an address on a private network. The server answers only to `localhost` and to the names in `ENZO_ALLOWED_HOSTS`, so add the name the phone uses to reach it.

`just dev` runs its server on `127.0.0.1:4318`, whatever `ENZO_HOST` and `ENZO_PORT` are, so it can run beside the real one. Open the address that Vite prints, which passes `/api` to that server.

Enzo's data is one file, `~/.enzo/enzo.db`. Set `ENZO_DATA_DIR` to keep it somewhere else. `just dev` always uses `~/.enzo-dev`, whatever `ENZO_DATA_DIR` is, so development never touches real data. All the settings are listed in [`apps/server/CLAUDE.md`](apps/server/CLAUDE.md).

The layout and the rules for changing it are in [`CLAUDE.md`](CLAUDE.md).
