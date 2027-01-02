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
| `just ask-tests`     | Asks Claude, or a model on this Mac, 23 test questions. See [Checking Claude's answers](#checking-claudes-answers)         |
| `just build`         | Builds the web app                                                                                                         |
| `just start`         | Runs the server, which also serves the built web app                                                                       |
| `just agent-install` | Has macOS run Enzo whenever you are logged in. See [Running Enzo for real](#running-enzo-for-real)                         |
| `just update`        | Pulls, installs, builds and replaces the Enzo that is running                                                              |
| `just agent-remove`  | Stops the Enzo that macOS runs and deletes its agent file, and leaves Enzo's data                                          |
| `just agent-check`   | Says whether that Enzo is installed, running and answering, and where to look when it isn't                                |

The server listens on `127.0.0.1:4317`. Set `ENZO_HOST` and `ENZO_PORT` to change that. Enzo has no sign-in, so only ever set the host to an address on a private network. The server answers only to `localhost` and to the names in `ENZO_ALLOWED_HOSTS`, so add the name the phone uses to reach it.

`just dev` runs its server on `127.0.0.1:4318`, whatever `ENZO_HOST` and `ENZO_PORT` are, so it can run beside the real one. Open the address that Vite prints, which passes `/api` to that server.

Enzo's data is one file, `~/.enzo/enzo.db`. Set `ENZO_DATA_DIR` to keep it somewhere else. `just dev` always uses `~/.enzo-dev`, whatever `ENZO_DATA_DIR` is, so development never touches real data. `just seed` fills that database with made-up goals, deliverables, tasks, work sessions, hours targets, stress ratings with their contributors, and conversations, and 120 days of history with their snapshots, and replaces everything that is in it. All the settings are listed in [`apps/server/CLAUDE.md`](apps/server/CLAUDE.md).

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
- **Settings:** `just agent-install` takes `ENZO_HOST`, `ENZO_PORT`, `ENZO_ALLOWED_HOSTS`, `ENZO_BACKUP_DIR`, `ENZO_LOG_LEVEL`, `ENZO_ANTHROPIC_KEY_FILE`, `ENZO_ANTHROPIC_MODEL`, `ENZO_LOCAL_MODEL`, `ENZO_LOCAL_MODEL_NAME`, `ENZO_LOCAL_MODEL_URL`, `ENZO_LOCAL_MODEL_KEY_FILE`, `ENZO_WHISPER_BIN` and `ENZO_WHISPER_MODEL` from the shell and saves them for the Enzo that macOS runs. The next install keeps the ones you don't set again. One that you set to empty, as in `ENZO_HOST= just agent-install`, goes back to its default. `ENZO_DATA_DIR` is ignored here: the data is always in `~/.enzo`. `just agent-remove` deletes the saved settings too.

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

### Answers from Claude

Without an Anthropic key, the chat plays a scripted answer and nothing leaves the Mac, unless you pick [a model on this Mac](#answers-from-a-model-on-this-mac), which needs no Anthropic key. With one from [Anthropic](https://platform.claude.com), Claude answers, and your questions and what Enzo reads to answer them go to Anthropic.

1. Open Settings in Enzo, on the Mac or on your phone.
2. In the AI card, paste the key in the field of the "Anthropic key" row and press "Save key". The row then says "Set", and the card names the model that answers, at Anthropic.
3. In the row "Model", pick Claude Sonnet 5.6, Claude Opus 5.6 or Claude Haiku 5.5. It answers from your next question, with no restart. Until you pick one, Claude Sonnet 5.6 answers, or the model that `ENZO_ANTHROPIC_MODEL` names.

Once a key is saved, your next question goes to Claude, with no restart, unless a model on this Mac is picked. To replace the key, save another one the same way. Enzo never shows a saved key, and doesn't check it with Anthropic: a wrong one shows when you ask something, as "The model didn't accept Enzo's key."

Enzo keeps the key in the file `~/.enzo/anthropic-key` on the Mac, which only you can read. The key is in no backup and no export. To go back to the scripted answer, press "Remove key" in the same row and confirm. Enzo then deletes that file and sends nothing from your next question on, with no restart either.

`ENZO_ANTHROPIC_KEY_FILE` names another file, as a full path. `ENZO_ANTHROPIC_MODEL` names the model that answers until you pick one in Settings, and your pick wins over it from then on. It can be another of Anthropic's models, which Settings then lists by its id beside the three. Name only one that supports low effort, which Enzo always asks for. With any other, every question ends in "Something went wrong on the server." `just ask-tests` doesn't go by your pick: it asks the model of `ENZO_ANTHROPIC_MODEL`, unless you have it [ask a model on this Mac](#checking-claudes-answers). `just dev` keeps its key only in `~/.enzo-dev/anthropic-key`, so development never uses the real one.

#### Checking Claude's answers

Run `just ask-tests` before a change to the chat's instructions, its tools or its model is accepted. It asks Claude 23 questions about made-up data, and prints PASS or FAIL with the answer for each, then the tokens used. `just test` never runs it.

- **Claude needs the key,** and without one nothing is asked. Each run is billed to that key, and sends the questions and the made-up data to Anthropic. It never opens Enzo's own data.
- **To try another model,** run `ENZO_ANTHROPIC_MODEL=<model> just ask-tests`. It takes the key file and the model from the shell or their defaults, and doesn't read the settings that `just agent-install` saved, nor the model that you picked in Settings.
- **To try a model on this Mac,** have oMLX serve it at `http://127.0.0.1:8000`, and run `ENZO_ASK_MODEL=local ENZO_LOCAL_MODEL=<id> just ask-tests`, with the id that oMLX lists. If oMLX answers at another address on this Mac, such as on another port, add `ENZO_LOCAL_MODEL_URL=http://127.0.0.1:8123`. Enzo refuses an address that is on another computer. It needs no Anthropic key, costs nothing and sends nothing off the Mac. If oMLX asks for a key of its own, it takes it from [the same file](#answers-from-a-model-on-this-mac) as Enzo. The last line names the model that was asked, as `Local (<id>)`. When oMLX isn't running or can't load the model, each question that is asked ends with "Can't reach the model on this Mac. Check that oMLX is running." When oMLX refuses the key, it ends with "The model on this Mac didn't accept its key."
- **Read each FAIL before you trust it.** It checks only for words that an answer must and must not have, so it can fail a right answer that is worded in another way. The questions and their checks are in `apps/server/src/ai/askTests/questions.ts`.

### Answers from a model on this Mac

A model that oMLX serves on the Mac can answer the chat in place of Claude. It needs no Anthropic key and costs nothing, and nothing leaves the Mac while it answers.

1. Have oMLX serve the model at `http://127.0.0.1:8000`, on the Mac that runs Enzo. If it answers at another address on that Mac, set `ENZO_LOCAL_MODEL_URL` to it in the next step too.
2. Give Enzo the model's id, as oMLX lists it, and what you call it:

```sh
ENZO_LOCAL_MODEL=gemma-4-26B-A4B-it-QAT-MLX-4bit ENZO_LOCAL_MODEL_NAME=Gemma just agent-install
```

3. Open Settings in Enzo, and in the row "Model" pick "Gemma, on this Mac". It answers from your next question, with no restart. To go back, pick one of the Claude models.

Without `ENZO_LOCAL_MODEL_NAME`, Settings lists the model by its id. Once `ENZO_LOCAL_MODEL` is empty or names another model, your pick no longer counts, and the model that `ENZO_ANTHROPIC_MODEL` names answers.

If oMLX is set to ask for a key, put that key, and nothing else, in the file `~/.enzo/local-model-key` on the Mac. Make the file yourself, since Settings has no row for it, and run `chmod 600 ~/.enzo/local-model-key` so that only you can read it. Enzo sends the key from your next question on, with no restart. `ENZO_LOCAL_MODEL_KEY_FILE` names another file, as a full path. With no file, or one that can't be used, Enzo asks the model with no key. `just dev` reads only `~/.enzo-dev/local-model-key`, so development never uses the real one.

When oMLX isn't running, can't load the model or stops in the middle, the answer ends with "Can't reach the model on this Mac. Check that oMLX is running." When it refuses the key, the answer ends with "The model on this Mac didn't accept its key."

### Dictation

Enzo's server can turn a short recording into text with [whisper.cpp](https://github.com/ggml-org/whisper.cpp), which runs on the Mac. The recording never leaves the Mac that runs Enzo, and it isn't kept: Enzo deletes it as soon as it is transcribed. Once it is set up, the box in Chat has a mic button. Press it, ask your question and press it again, and the text is in the box for you to edit and send.

1. Install whisper.cpp with `brew install whisper-cpp`. On a Mac with Apple silicon that puts `whisper-cli` at `/opt/homebrew/bin/whisper-cli`.
2. Download a model, such as `ggml-large-v3-turbo.bin`, from <https://huggingface.co/ggerganov/whisper.cpp/tree/main> into a folder outside the repo.
3. Give Enzo the full path of both:

```sh
ENZO_WHISPER_BIN=/opt/homebrew/bin/whisper-cli ENZO_WHISPER_MODEL="$HOME/whisper-models/ggml-large-v3-turbo.bin" just agent-install
```

A recording is in English, and at most 2 minutes long. Without both settings, or when one names a file that isn't there, Enzo works as before, with no mic button.

A browser gives a page the microphone only over HTTPS or on `localhost`. On the phone, open Enzo at its `https://` address, such as the one that Tailscale can give it. At an `http://` one there is no mic button.

## More

The layout and the rules for changing it are in [`CLAUDE.md`](CLAUDE.md).
