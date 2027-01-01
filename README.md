# Enzo

A personal planner and tracker: goals, the deliverables that achieve them, daily tasks, and frozen snapshots of how it's going. It runs on one Mac, and a phone connects to it.

## Commands

Enzo needs Node 22 or later and [`just`](https://github.com/casey/just).

| Command              | What it does                                                                                                               |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `just test`          | Installs the packages, checks formatting, lint rules, the import rules and the types, and runs all but the `browser` tests |
| `just test server`   | The same, but runs only the tests of one or more areas: `web`, `server`, `ui`, `shared`, `browser`                         |
| `just browser`       | Runs the browser tests alone, in headless Chromium, which it downloads the first time                                      |
| `just lint`          | Checks formatting, lint rules and the import rules between packages                                                        |
| `just format`        | Fixes what the linter can fix by itself                                                                                    |
| `just dev`           | Runs the server and the web app for development                                                                            |
| `just seed`          | Fills the development database with made-up data, in place of what is there                                                |
| `just build`         | Builds the web app                                                                                                         |
| `just start`         | Runs the server, which also serves the built web app                                                                       |
| `just agent-install` | Has macOS run Enzo whenever you are logged in. See [Running Enzo for real](#running-enzo-for-real)                         |
| `just update`        | Pulls, installs, builds and replaces the Enzo that is running                                                              |
| `just agent-remove`  | Stops the Enzo that macOS runs and deletes its agent file, and leaves Enzo's data                                          |
| `just agent-check`   | Says whether that Enzo is installed, running and answering, and where to look when it isn't                                |

The server listens on `127.0.0.1:4317`. Set `ENZO_HOST` and `ENZO_PORT` to change that. Enzo has no sign-in, so only ever set the host to an address on a private network. The server answers only to `localhost` and to the names in `ENZO_ALLOWED_HOSTS`, so add the name the phone uses to reach it.

`just dev` runs its server on `127.0.0.1:4318`, whatever `ENZO_HOST` and `ENZO_PORT` are, so it can run beside the real one. Open the address that Vite prints, which passes `/api` to that server.

Enzo's data is one file, `~/.enzo/enzo.db`. Set `ENZO_DATA_DIR` to keep it somewhere else. `just dev` always uses `~/.enzo-dev`, whatever `ENZO_DATA_DIR` is, so development never touches real data. `just seed` fills that database with made-up goals, deliverables and tasks, and replaces everything that is in it. All the settings are listed in [`apps/server/CLAUDE.md`](apps/server/CLAUDE.md).

## Running Enzo for real

On a Mac, Enzo can run by itself, with no terminal open. Install it from a checkout that stays where it is, not from a worktree, because it runs from that folder:

```sh
just install
just build
just agent-install
```

The last one waits until Enzo answers, and prints its address and where its log is. The address is <http://127.0.0.1:4317>, unless you set Enzo up for [your phone](#on-your-phone). From then on macOS starts Enzo when you log in, and starts it again if it stops. After a restart of the Mac, log in first. Enzo isn't there before that.

- **When Enzo doesn't open:** run `just agent-check`. It says whether Enzo is installed, running and answering, and where to look when it isn't. It changes nothing.
- **Update it:** run `just update` in the checkout that Enzo runs from. It pulls, installs, builds and replaces the Enzo that is running.
- **Remove it:** run `just agent-remove`. Your data stays in `~/.enzo`.
- **Data:** `~/.enzo/enzo.db`, with the nightly copies in `~/.enzo/backups` unless `ENZO_BACKUP_DIR` names another folder.
- **Log:** `~/.enzo/enzo.log`.
- **Settings:** `just agent-install` takes `ENZO_HOST`, `ENZO_PORT`, `ENZO_ALLOWED_HOSTS`, `ENZO_BACKUP_DIR` and `ENZO_LOG_LEVEL` from the shell and saves them for the Enzo that macOS runs. The next install keeps the ones you don't set again. One that you set to empty, as in `ENZO_HOST= just agent-install`, goes back to its default. `ENZO_DATA_DIR` is ignored here: the data is always in `~/.enzo`. `just agent-remove` deletes the saved settings too.

### On your phone

Your phone reaches Enzo over a private network tool such as [Tailscale](https://tailscale.com), set up on both the Mac and the phone. Install Enzo with the Mac's address and name on that network:

```sh
ENZO_HOST=100.64.0.7 ENZO_ALLOWED_HOSTS=studio.example-net.ts.net just agent-install
```

- `ENZO_HOST` is the Mac's private network address. Enzo then listens only there, so <http://127.0.0.1:4317> no longer answers.
- `ENZO_ALLOWED_HOSTS` is the Mac's private network name.

Then open `http://<name>:4317`, here `http://studio.example-net.ts.net:4317`, on the phone and on the Mac.

To open Enzo like an app, open that address in Safari on an iPhone, and choose Share, then Add to Home Screen. Tapping its icon then opens Enzo full screen, with no browser bars.

After you log in to the Mac it can take a moment until Enzo answers. It can't start before the private address is up, and macOS tries again about every 10 seconds.

**Never open the port to the internet,** such as by forwarding it on your router. Enzo has no sign-in, so anyone who reaches it can read and change everything.

## More

The layout and the rules for changing it are in [`CLAUDE.md`](CLAUDE.md).
