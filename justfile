# Enzo's commands. `just test` is what hive and the pull request check run.

# Install, check formatting, lint rules and the import rules between packages,
# check the types, then run the tests. The lint and the types cover the whole
# repo, whatever the areas. With no areas, all of the tests run but those of
# `browser`, which need Chromium. Naming that area downloads it first.
# Areas: web, server, ui, shared, browser. Example: `just test server shared`.
test *areas: install
    {{ if areas =~ '(^| )browser( |$)' { "npx --no-install playwright install chromium" } else { "" } }}
    npm run lint
    npm run typecheck
    npx --no-install vitest run {{ if areas == "" { "--project '!browser'" } else { "--project " + replace(areas, " ", " --project ") } }}

# Run the browser tests: the built web app and the real server, in headless
# Chromium. Downloads Chromium unless it is there. No lint and no type check.
browser: install
    npx --no-install playwright install chromium
    npx --no-install vitest run --project browser

# Reads changed file paths on standard input and prints the test areas they need,
# one per line. Ends with code 1 when a change needs every area that plain
# `just test` runs. hive runs this for `hive test --changed`, before anything is
# installed.
changed:
    @awk -f scripts/changed.awk

# Check formatting, lint rules and the import rules between packages.
lint: install
    npm run lint

# Fix what the linter can fix by itself.
format: install
    npm run format

# Install exactly what package-lock.json lists. A new worktree starts with nothing.
install:
    npm ci --no-audit --no-fund

# Run the server and the web app for development.
dev:
    npm run dev

# Fill the database of `just dev`, ~/.enzo-dev/enzo.db, with made-up goals,
# deliverables and tasks. Replaces everything that is in it, also while
# `just dev` runs, and never touches real data.
[no-exit-message]
seed:
    @cd apps/server && node --import tsx src/seed/cli.ts

# Ask the real model 23 questions about made-up data, and print a pass or fail
# for each and the tokens used. It asks Claude, which needs an Anthropic key, and
# each run is billed to it. With ENZO_ASK_MODEL=local it asks the model that
# ENZO_LOCAL_MODEL names, through oMLX on this Mac, for free and with no Anthropic
# key. Run it by hand before a change to the chat's instructions, tools or model
# is accepted. `just test` never runs it.
[no-exit-message]
ask-tests:
    @cd apps/server && node --import tsx src/ai/askTests/cli.ts

# Open the design system gallery: every token and component, in both modes.
gallery:
    npm run gallery --workspace @enzo/ui

# Build the web app, which the server then serves.
build:
    npm run build

# Run the server as it runs on the Mac Studio.
start:
    npm run start

# Have macOS run Enzo from this checkout whenever you are logged in, or replace
# the agent that does. It builds nothing, so run `just build` first. The ENZO_*
# settings in the shell, all but ENZO_DATA_DIR, go into the agent file, and the
# next install keeps them.
[no-exit-message]
agent-install:
    @cd apps/server && node --import tsx src/agent/cli.ts install "$(command -v node)"

# Stop that agent and delete its file. Enzo's data stays.
[no-exit-message]
agent-remove:
    @cd apps/server && node --import tsx src/agent/cli.ts remove

# Say whether that agent is installed, running and answering, and where to look
# when it isn't. Changes nothing.
[no-exit-message]
agent-check:
    @cd apps/server && node --import tsx src/agent/cli.ts check

# Update the Enzo that runs from this checkout: pull, install, build, then
# replace it. Only the last step replaces the Enzo that is running, so a pull,
# an install or a build that fails leaves the old one up.
[no-exit-message]
update:
    @echo "Was on $(git rev-parse --short HEAD)."
    git pull --ff-only
    just install
    just build
    just agent-install
    @echo "Now on $(git rev-parse --short HEAD)."
