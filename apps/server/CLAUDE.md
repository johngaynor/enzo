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
| `src/errorHandler.ts`   | The one error handler. `app.ts` sends the same shape for a path that doesn't exist.                                                 |
| `src/domain/errors.ts`  | `AppError`, `NotFoundError` and `ConflictError`. Throw these, or add a class beside them.                                           |
| `src/hostCheck.ts`      | The `Host` and `Origin` check, and `LOCAL_HOSTS`.                                                                                   |
| `src/config.ts`         | `readConfig`, the one check of the settings below, and `MODEL_PRICES`, what each of Anthropic's models costs, by its id.            |
| `src/db/open.ts`        | `openDatabase`, `closeDatabase`, `pingDatabase`, `inTransaction`, and the `Db` and `Queryable` types.                               |
| `src/db/migrate.ts`     | `runMigrations`, which applies the migrations safely at start.                                                                      |
| `src/db/schema.ts`      | Tables and `moment`. After a change, run `npm run db:generate --workspace @enzo/server` and commit. No packages? See "Database".    |
| `src/db/meta.ts`        | `getMeta` and `setMeta` on the `app_meta` table. See "Jobs" for when to use it.                                                     |
| `src/db/backup.ts`      | `backupDatabase`, which makes a copy, `listBackups`, the whole copies, newest first, and `lastBackupAt`, when the newest was made.  |
| `src/db/snapshots.ts`   | `read…Content` (live), `find…Snapshot` (saved), and more. `workSnapshots.ts` beside it has the work part of a week or month.        |
| `src/domain/backups.ts` | Which night a backup is for, when a night begins, how many copies are kept, and the names of the files.                             |
| `src/jobs/index.ts`     | `createJobs`, which takes the backup folder and returns the list of jobs. Add each new job to it.                                   |
| `src/jobs/backup.ts`    | `runBackup`, the nightly copy of the database. Copy its shape for a job that must be `async`.                                       |
| `src/jobs/catchUp.ts`   | `runCatchUp`, which carries tasks over and saves each day due, then a week or month (with work) or quarter it ends. See "Routes".   |
| `src/jobs/carryOver.ts` | `runCarryOver`, which moves unfinished tasks on to today. Only for a route's own transaction, after a write that may need it.       |
| `src/jobs/scheduler.ts` | The `Job` type, `runJobs` and `startScheduler`.                                                                                     |
| `src/routes/health.ts`  | The smallest real route. Copy its shape for a new route file.                                                                       |
| `src/agent/agent.ts`    | `installAgent`, `removeAgent`, `checkAgent`, given `launchctl`, `plutil`, `fetch` and the clock. `agentFile.ts` fills `enzo.plist`. |
| `src/db/tokenUses.ts`   | `addTokenUse`, which saves what one call to the model used, and `listTokenUses`. Deleting a conversation keeps these rows.          |
| `src/ai/chat.ts`        | `answerQuestion`, the chat's loop. It takes the model, tools, instructions, `now` and a recorder, and knows no HTTP or database.    |
| `src/ai/model/model.ts` | `ChatModel`, which every provider supplies, Enzo's shapes for a conversation and a tool request, and `ModelError`.                  |
| `src/ai/model/`         | `createAnthropicModel`, `createScriptedModel`, a stand-in for tests, `readKey`, `saveKey` and `removeKey`. See "The chat's model".  |
| `src/ai/model/local.ts` | `createLocalModel`, the model that oMLX serves. `LocalModel` and the pick `local:<id>` come from `src/domain/chatModel.ts`.         |
| `src/ai/tools/tool.ts`  | `ChatTool` and `defineChatTool`, with the two marks. Copy `getDay.ts` beside it for a new tool, or `goalChanges.ts` to propose.     |
| `src/ai/tools/index.ts` | `createTools`, the list of every tool, such as `list_deadlines`. Add each new one to it. `toolsFor` gives a model's tools.          |
| `src/db/chatChanges.ts` | The changes that the chat proposed: `addChatChanges`, `listChatChanges` and `decideChatChanges`, and their undo records.            |
| `src/changes/`          | The writes, such as `goals.ts` and `editTask.ts`, `applyChange.ts` for a confirmed one, and `recordWrite.ts` for undo.              |
| `src/speech/`           | `createTranscriber`, which turns a WAV into text with whisper.cpp, one at a time, and `runProgram`, which starts and kills it.      |
| `src/testApp.ts`        | `buildTestApp`, `openTestDatabase`, `listTables` and `TEST_NOW`, for tests. In `src`, so that tests beside the code can import it.  |

The error shape, its codes and the health shape are in `packages/shared/src/api.ts`. The rules for weeks, months and quarters, such as `periodOf` and `periodFreezesAt`, are in `packages/shared/src/periods.ts`. `splitSession`, which says the day and the week that each part of a work session counts for, is in `packages/shared/src/work.ts`.

## Settings

`index.ts` reads these once. Every one but `ENZO_LOCAL_MODEL` and the two of whisper.cpp has a default, and an empty one counts as not set. A bad one stops the server at start with one line that names it.

| Setting              | Default                      | What it sets                                                                                                                                                                                                                                                   |
| -------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENZO_HOST`          | `127.0.0.1`                  | The one address to listen on. `0.0.0.0` is refused. `npm run dev` clears this setting.                                                                                                                                                                         |
| `ENZO_PORT`          | `4317`                       | The port. `npm run dev` always uses `4318`, so development runs beside the real server.                                                                                                                                                                        |
| `ENZO_DATA_DIR`      | `~/.enzo`                    | The folder that holds `enzo.db`, as a full path, and the nightly copies in `backups` unless `ENZO_BACKUP_DIR` is set. `npm run dev` always uses `~/.enzo-dev`, so development never touches real data.                                                         |
| `ENZO_BACKUP_DIR`    | `backups` in the data folder | The folder for the nightly copies of the database, as a full path, such as one on another drive. Copies already in the old folder stay there. Don't share one folder between two databases: the copies have the same names. `npm run dev` clears this setting. |
| `ENZO_ALLOWED_HOSTS` | none                         | More host names the server answers to, with commas between and no ports, such as the Mac Studio's private network name. Without it, a phone that opens that name gets a 403.                                                                                   |
| `ENZO_LOG_LEVEL`     | `info`                       | How much the server logs.                                                                                                                                                                                                                                      |

Two more set the chat's model. Neither is ever the key itself.

| Setting                   | Default                            | What it sets                                                                                                                                                           |
| ------------------------- | ---------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ENZO_ANTHROPIC_KEY_FILE` | `anthropic-key` in the data folder | The file that holds Anthropic's key and nothing else, as a full path. Settings makes it. `npm run dev` clears this setting, so development never touches the real key. |
| `ENZO_ANTHROPIC_MODEL`    | `claude-sonnet-5-6`                | Which of Anthropic's models answers when there is a key, until John picks one in Settings. It must support low effort, which the adapter always asks for.              |

Two more name a model that oMLX serves on this Mac, which John can then pick in Settings beside Claude's. `npm run dev` takes them from the shell. `readConfig` gives both as the object `localModel`, which is undefined without the first, so pass that on whole.

- `ENZO_LOCAL_MODEL` is the model's id, as oMLX lists it. It has no default, and without it there is no such choice.
- `ENZO_LOCAL_MODEL_NAME` is what a person calls it, such as "Gemma". It is the id when it isn't set.

`ENZO_LOCAL_MODEL_URL` is where oMLX answers, `http://127.0.0.1:8000` by default, and it goes into `localModel` as its `address`. It must be an `http` or `https` address whose host is `127.0.0.1`, `localhost` or `[::1]`, so that a model on this Mac is never somewhere else. The server refuses any other, also while `ENZO_LOCAL_MODEL` is empty. Only its scheme, host and port count, and a path after them is dropped.

`ENZO_LOCAL_MODEL_KEY_FILE` is the file that holds oMLX's own key and nothing else, as a full path, `local-model-key` in the data folder by default. It goes into `localModel` as its `keyFile`, and is never the key itself. John makes the file by hand, and it need not exist. `npm run dev` clears this setting, so development never reads the real key.

Two more say where whisper.cpp is. Transcription is set up when both are set and each names a file that is there, which is checked on each request. `npm run dev` takes them from the shell.

- `ENZO_WHISPER_BIN` is the full path of whisper.cpp's `whisper-cli`, since macOS starts Enzo without Homebrew's folder on its `PATH`. It has no default.
- `ENZO_WHISPER_MODEL` is the full path of the model's file, outside the repo. It has no default.

The launchd agent's server gets them from the agent file. `just agent-install` writes each one that is set in the shell there, keeps the others that the installed file has, and drops one that is set to empty. `ENZO_DATA_DIR` is the exception: the agent's is always `~/.enzo`. A new setting that the agent should take goes into `KEPT_SETTINGS` in `src/agent/agentFile.ts`.

## Folders

```text
src/
  index.ts     the only file that listens on a port or starts the clock. Only it and the files named cli.ts read the environment
  app.ts       buildApp(options): builds the whole server and returns it without listening
  routes/      one file per resource, each a Fastify plugin: goals.ts, tasks.ts, ...
  domain/      rules as plain functions: no Fastify, no Drizzle, no clock of their own
  changes/     what an API route and a confirmed proposal of the chat both write, in the caller's transaction
  db/          the connection, the Drizzle schema, the queries, and migrations/
  jobs/        what runs on the clock, as plain functions that take `now` and the database
  agent/       what makes macOS run the server by itself. cli.ts runs by hand, never in the server
  seed/        the made-up data of the development database. cli.ts is what `just seed` runs, never in the server
  ai/          the chat. chat.ts is the loop, tools/ what the model may call, model/ one adapter per provider
               askTests/ is what `just ask-tests` asks the real model. Its cli.ts runs by hand, never in the server
  speech/      turns a recording into text with whisper.cpp on this Mac. Not in ai/, since it calls no model provider
```

A request moves one way: a route checks the input, calls `domain` or `db`, and returns the result. `domain` never imports from `routes` or `db`. `db` never imports from `routes`. Only files in `db/` import Drizzle or `better-sqlite3`.

## Building the app

- **`buildApp` takes everything that varies as options:** the clock, the database, the backup folder, `modelInUse`, which gives the chat's model as it is now, `configuredModel`, the id of the one that answers until John picks, `localModel`, the model on this Mac, if there is one, the key's file, the models' prices, `whisper`, which has the paths of whisper.cpp and its model and what starts it, the allowed host names, the logger setting. It reads no environment variables and never calls `listen`. That is what lets every test build its own server.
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
- **Handlers are short and `async`, and return the value.** To change the status, call `reply.code(201)` and then return the value. For a 204, call `reply.code(204)` and return nothing. Don't mix `return` and `reply.send()` in one handler. No rule about goals or days is written in a handler: it goes in `domain`, or in `shared` when the web app needs it too.
- **All API routes sit under `/api`,** named for the thing: `GET /api/tasks`, `POST /api/tasks`, `PATCH /api/tasks/:id`, `DELETE /api/tasks/:id`. An action that isn't a plain edit gets a verb under the thing, such as `POST /api/tasks/:id/complete`. Each operation is complete by itself and isn't shaped for one screen, because version 2 will call the same ones.
- **A `GET` never changes anything.** A page on another site can make a browser send one. The one exception is that it may run the catch-up, `runCatchUp`, which carries tasks over and saves the snapshots of the days, weeks, months and quarters that are due, each longer period before the day after it, and so does only what the clock makes due anyway.
- **Every route that creates, changes or deletes a task, a deliverable, a goal, a work session, a stress rating, a stress contributor or the hours target calls `runCatchUp` first,** outside its own transaction. Without it, a change made just after noon would get into the day that is frozen, on a Monday into the week, on the 1st into the month, and on a quarter's first day into the quarter. The hours target applies from the Monday of the current week, which on the 1st or later can be in the month that is frozen.
- **A stress contributor is removed, and never deleted.** `/api/stress-contributors` sets its `removed_at`, so it leaves the list and stays on the ratings that named it, and adding its name again puts that same one back. A frozen week or month keeps the names that its ratings' contributors had as it was saved, so a later rename or removal doesn't change it. The chat can't see any of this, so nothing in `src/ai` may read it, and `just lint` refuses the import.
- **A snapshot's plans and its work are kept apart.** `snapshots` holds the plans. `work_snapshots` holds the hours and the stress ratings of a week or a month, with their contributors and no note, and the target of the week or of each week of the month. Never put work in `snapshots`, `src/db/snapshots.ts` or `src/domain/snapshots.ts`, so that what reads the plans for the chat can't get it.
- **No route can change or delete a snapshot.** Don't add one.
- **Routes that need the time call the `now` they were given,** once per request, and pass the value down.
- **`POST /api/chat` streams server-sent events.** It returns a Node `Readable`, and each event is one `data:` line of JSON and a blank line. Fastify doesn't check a stream against the response schema, so the route checks each event with `ChatEventSchema` itself. Bad input is a plain 400, but once the stream has begun the status is 200, and a failure is an `error` event.
- **The chat's conversations are saved, and the client never sends them.** It sends a question and the id of its conversation, or none to start one, and the stream's first event is that id with the turn that the question was saved as. The question is saved before the stream begins, and the answer however it ends, as `finished`, `stopped` or `failed`. `src/db/conversations.ts` has the queries, and `src/domain/conversations.ts` refuses a question after the 40th and says what the model is given of earlier turns, which is always all of them. The limit itself is `MAX_TURNS` in `@enzo/shared`, since the Chat screen shows it too.
- **With the setting `use-ai` off, no question reaches a model.** `POST /api/chat` reads it first and answers 409 with the code `ai_off`, before anything is saved. The loop asks again before each call to the model, through `isAiOn`, so turning it off during an answer ends that answer with an `ai_off` event. A call that has begun is not cut short.
- **Every call to the model gets a row in `token_uses`,** also one that failed, with its counts empty. Only `just ask-tests` saves none: it prints the tokens it used.
- **`POST /api/chat` calls `runCatchUp` once, before it asks the model,** since a day's tasks depend on carry-over. No tool calls it. What the model is told first, with today's date, is `chatInstructions` in `src/ai/instructions.ts`.
- **Every chat tool carries two marks:** `access`, which is `read` or `write`, and `data`, which is `plans`, `work` or `mentals`. `toolsFor` keeps one that reads work or Mentals from a model that sends data off the Mac Studio. The chat's route calls it for the model of each question.
- **The chat changes data only after John confirms.** A tool with `access: "write"` checks its input as the API route for that change does, hands back a `proposal`, and never writes. An edit proposes only the fields that change, as `changedFields` in `src/ai/tools/proposals.ts` picks them for goals and deliverables. Its proposals are saved in `chat_changes` with the answer once that is finished, and an answer that stopped or failed saves none. To add such a tool, put what the route writes in a function in `src/changes/`, call that from the route, and give the tool its case in `applyChange`. A tool that deletes also goes into `DELETING_TOOLS` in `src/db/chatChanges.ts`. Its changes then reach the web app with `deletes: true`, which gives Confirm its destructive look. It goes into `PROPOSE` beside `refuseStaleDelete` in `src/ai/tools/deletes.ts` too, by which a confirm refuses a delete whose summary no longer holds.
- **`POST /api/chat/changes/confirm` and `/cancel` decide on all that one answer proposed,** given the conversation and the turn. Confirming calls `runCatchUp` first and then makes every change in one transaction, or none when one is refused, which is a 409, and all of them still wait. With nothing waiting both answer 409. Neither asks the model, so both work with the AI off and over the monthly limit.
- **`POST /api/chat/changes/undo` puts back every row that a confirm touched,** as it was and with its old id. The confirm runs inside `recordWrite` in `src/changes/recordWrite.ts`, which compares the goals, deliverables, tasks and their history before and after, and saves what differs in `chat_undo_records`. So a new tool that writes needs nothing of its own for undo, but a new table that such a write can touch goes into `readPlanTables`, `src/db/planRows.ts`, `src/domain/undo.ts` and `RecordedRowSchema`. Undoing calls `runCatchUp` first. It is a 409 that writes nothing when a recorded row has changed since, also by a carry-over, when something new hangs from a row that it would delete, when a date change or a move that it would delete has a later one after it, or when a row to put back points at one that is gone. It then works out again the achieved day of each goal whose deliverables it touched, since John may have finished or reopened others meanwhile. It doesn't ask whether a day is frozen. Only John's button calls it: no tool does.
- **A new question cancels what still waits in its conversation,** in the transaction that saves the question. An answer that ends after a later question was saved has its proposals saved as cancelled. `earlierTurns` in `src/domain/conversations.ts` tells the model what became of each.
- **The server builds an answer's source line** from the tools that ran and didn't fail. The model never writes it.
- **The server never sends a question to the model again by itself.** Only the client asking again does. When the client goes away, the route aborts the signal that the model was given.
- **`GET /api/chat/status` says which model answers,** by the name that `token_uses` records and by the one for a person, which company questions are sent to, and whether they leave the Mac Studio. `runsOnThisMac` tells the local model from the stand-in, since both have a `provider` of `null`. It also says whether the key is `present`, `missing` or `unusable`, and the full path of its file, and never the key. `models` lists the models that John can pick, each with its id and its name, also with no key, and the local one with `runsOnThisMac: true`. `canTranscribe` says whether transcription is set up. Settings and Chat both show the status.
- **`PUT /api/chat/key` saves Anthropic's key,** in place of the one that is there, in the file that the config names and never in the database, which is backed up and exported. `saveKey` in `src/ai/model/keyFile.ts` writes a new file with mode 600 and renames it over the old one. A key is one run of 1 to 512 visible ASCII characters, `AnthropicKeySchema` in `@enzo/shared`. Saving one asks Anthropic nothing.
- **`DELETE /api/chat/key` removes the key,** which is what "Remove key" in Settings sends. `removeKey` beside `saveKey` deletes the key's file, and a new file that a save cut short left behind. With no file it answers 204 too.
- **A key never comes back out.** No answer and no log line holds one, in whole or in part. When a save or a removal fails, the log gets only the error's name and code.
- **`GET /api/chat/cost` gives what the chat has cost this month,** in dollars that aren't rounded, and the ids of Anthropic's models that were called and have no price. `src/domain/chatCost.ts` works it out from `token_uses` and the prices, by the calendar month in local time. It reads a model's id out of the saved name, `Claude (<id>)`, so keep that form. Any other name is free, such as the stand-in's and the local model's, `Local (<id>)`. When you let another model of Anthropic's answer, add its price to `MODEL_PRICES` in `src/config.ts`.
- **`POST /api/chat` refuses a question once the month's cost has reached the limit that John set,** with a 409 and the code `over_monthly_limit`, before the question is saved. `checkMonthlyLimit` in `src/domain/chatCost.ts` compares the cost of `GET /api/chat/cost` with the setting `ai-monthly-limit`, which is `off` or the dollars as text. It is checked only before a question, so the last answer can go past the limit, and calls to a model with no price don't count. A question for the model on this Mac goes through, since it costs nothing. The route goes by `runsOnThisMac` for that, and not by `sendsDataOut` or `provider`, so the limit does stop the stand-in.
- **`POST /api/transcriptions` gives the text of a WAV recording,** which is its whole body, of at most 4 MB. The text is empty when nothing was heard. `createTranscriber` in `src/speech/transcribe.ts` runs whisper.cpp on one recording at a time, kills a run after 60 seconds, and keeps the WAV in a temporary folder only while it runs. The route stops it in a `preClose` hook, so that a server that stops leaves no recording behind. Its refusals have the codes `recording_too_large`, `not_a_wav` and `transcription_not_set_up`, and a run that fails is a 500 with `transcription_failed`.
- **A setting that isn't on or off gets a `PUT` of its own** beside `PUT /api/settings/:name`, as `ai-monthly-limit` and `chat-model` have, since a body schema can't see the name.

## The chat's model

- **`chooseModel` in `ai/model/choose.ts` picks the model, and reads the keys' files each time it is called.** When the pick is `local:<id>` of the `localModel` that it is given, it is that model, with or without a key of Anthropic's. It is then asked with the key in the `keyFile` of `localModel`, which `readKey` reads by the same rules, and with no real key when that file is missing or can't be used. For any other pick it is Claude with a usable file, and otherwise `createStandIn()`, which plays a scripted answer. It also gives the state of Anthropic's key, whatever the pick, and never a key itself. A file that can't be used never stops the server. `index.ts` logs a warning at start that names the file, for the key of the model that is picked only.
- **Ask `modelInUse` for the model, and keep none.** `index.ts` passes it to `buildApp`, and it calls `chooseModel` with the model of `getChatModel`. `GET /api/chat/status` asks it on each request, and `POST /api/chat` once for each question. So a saved key, a removed key or a new pick counts from the next question, and a question that is being answered keeps the model that it started with.
- **John picks the model in Settings,** which saves its id as the setting `chat-model` with `PUT /api/settings/chat-model`. `getChatModel` in `src/db/settings.ts` gives his pick, and until there is one the model of `ENZO_ANTHROPIC_MODEL`, which `GET /api/settings` then gives too. It has no entry in `SETTING_DEFAULTS`, since only the server knows that model.
- **A pick of the local model is saved as `local:<id>`,** by `localModelPick` in `src/domain/chatModel.ts`, since a bare id can't say which kind it was. Once the environment names no local model, or another, `getChatModel` gives the model of `ENZO_ANTHROPIC_MODEL`. It leaves the saved pick as it is, which counts again when the environment names that model again.
- **The choices are `modelChoices` in `ai/model/anthropic.ts`:** the three that have a name there, then the model of `ENZO_ANTHROPIC_MODEL` and the saved pick where they are others, by their ids, and the local model last, by its name. Any other id is a 400, whose answer doesn't quote it. To offer another of Anthropic's models, add its name there and its price to `MODEL_PRICES`.
- **Only `ai/model/anthropic.ts` imports `@anthropic-ai/sdk`,** and everything particular to Claude stays in it: the names of its models for a person, the length limit, the effort, the stop reasons, the errors, and the thinking that must go back with a tool's results.
- **The local model goes through the same adapter,** with its own options from `ai/model/local.ts`: the `address` of `localModel`, and thinking with a budget in place of low effort. It is the only model with `runsOnThisMac`, which is how to tell it from the stand-in, since both have no provider. It refuses a redirect, and sends four headers of its own in place of the SDK's, with oMLX's key or `not-needed` in `authorization`, so that nothing from an `ANTHROPIC_` setting of the shell goes along. By the same mark, `errorEvent` in `ai/chat.ts` gives it sentences of its own for `unreachable` and `bad_key`.
- **No error of the SDK's leaves the adapter,** not even as a `cause`, since its message can quote the question or the key.
- **A test of the adapter passes its own `fetch`,** and plays recorded shapes with made-up content. So does a test that saves a key, or passes a `localModel` and picks it, and then asks something. Every other test uses a scripted model. `buildTestApp` gives each app the path of a key file in a temporary folder, where there is none yet, so `createStandIn()` answers unless the test passes a `model`, saves a key or picks the local model. Its `fetch` throws unless the test passes one.
- **Only `just ask-tests` asks the real model about made-up data, by hand.** It asks the questions in `ai/askTests/questions.ts` about the data in `data.ts` beside them, which shares nothing with `seed/`. It asks the model of `ENZO_ANTHROPIC_MODEL`, or with `ENZO_ASK_MODEL=local` that of `ENZO_LOCAL_MODEL`, and not John's pick, since it never opens the database of the settings. `ENZO_ASK_MODEL` is read only by its `cli.ts` and isn't in `readConfig`. No test may start that file with both set, since it could reach the real oMLX. It refuses to run on the stand-in, which `chooseModel` marks with `isStandIn`. When you change that data, change the checks with it: each question must keep one right answer.

## How a feature fits together

A made-up example, with no real feature in it. The route loads, asks `domain` to decide, and writes. `domain` never touches the database, so its rules are tested with plain values.

```ts
// db/notes.ts: queries take a Queryable, so they work alone or inside a transaction.
export function findNote(db: Queryable, id: number) {
  return db.select().from(notes).where(eq(notes.id, id)).get();
}
export function saveNoteDone(db: Queryable, id: number, doneOn: Day) {
  db.update(notes).set({ doneOn }).where(eq(notes.id, id)).run();
}

// domain/notes.ts: a rule is a plain function of values and `now`. It throws an AppError to refuse.
export function dayToCredit(note: { day: Day }, now: Date): Day {
  if (!isDayOpen(note.day, now)) {
    throw new ConflictError("That day is frozen.", "day_frozen");
  }
  return note.day;
}

// routes/notes.ts: registered in app.ts with { prefix: "/api/notes", db, now }.
export const noteRoutes: FastifyPluginAsyncZod<{ db: Db; now: () => Date }> = async (
  app,
  options,
) => {
  const { db, now } = options;

  app.post(
    "/:id/complete",
    {
      schema: { params: z.object({ id: z.coerce.number().int() }), response: { 200: NoteSchema } },
    },
    async (request) => {
      const moment = now();
      return inTransaction(db, (tx) => {
        const note = findNote(tx, request.params.id);
        if (!note) {
          throw new NotFoundError("There is no note with that number.");
        }
        saveNoteDone(tx, note.id, dayToCredit(note, moment));
        return findNote(tx, note.id);
      });
    },
  );
};

// jobs/notes.ts: the same shape, listed in jobs/index.ts as { name: "notes", run: runNotes }.
export function runNotes(db: Db, now: Date): void {
  for (const day of daysDueAsOf(db, now)) {
    inTransaction(db, (tx) => carryOneDay(tx, day));
  }
}
```

### Ids, days and moments

The web app's examples follow these too.

- **An id is a whole number that SQLite hands out,** from 1. Every table with an id uses `autoIncrement`, so a deleted row's id is never used again, and an id copied into an old snapshot can't come to mean a newer row. A setting has no id and is found by its name. Check an id with `IdSchema`.
- **A day is stored as text in the form `2027-03-10`,** typed as `Day` from `packages/shared/src/days.ts`, and travels over the API as it is. The database doesn't check its form, so check every day that comes in with `DaySchema`.
- **A moment is stored as whole milliseconds and sent over the API as an ISO string.** The `moment` column type in `src/db/schema.ts` turns one into the other, so code only ever handles the ISO string and a row fits its shared schema as it is. Save one with `now.toISOString()`. The column refuses any other form. Check one with `MomentSchema`.

`src/db/schema.ts` imports only types from `@enzo/shared`, because `drizzle-kit` loads that file by itself.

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
  - `synchronous = FULL`, with `fullfsync` and `checkpoint_fullfsync` on, which is what makes a Mac's drive really flush. Most guides pick `NORMAL` for speed, which can lose the last writes in a power cut. Enzo writes a few rows a minute on a desktop computer, so it keeps the safe settings.
- **`better-sqlite3` is synchronous, and that is fine here.** End Drizzle queries with `.get()`, `.all()` or `.run()`. Queries take well under a millisecond at this size, so don't add worker threads or a pool.
- **Any change that touches more than one row or table runs in one `inTransaction(db, (tx) => ...)`.** Inside it, call the query functions with `tx`. The function must not be `async`: the types refuse one, because the driver would throw, undo what ran before the first `await`, and then save the rest outside any transaction. Carry-over, freezing and saving a snapshot are each one transaction.
- **Queries are functions in `db/` that take a `Queryable` as their first argument,** which is the database or a transaction. Routes and jobs call those functions and don't build queries themselves. Always pass values as parameters, which Drizzle does unless raw SQL is written with string joins.
- **The Drizzle schema is the server's own.** The types the web app sees come from the Zod schemas in `shared`, and the `response` schema on each route proves that a row fits them. Don't export Drizzle types out of `db/`, apart from the `Db` and `Queryable` handles that other folders pass along. `just lint` refuses an import of Drizzle or the driver outside `db/`.
- **Migrations are SQL files made by `npm run db:generate --workspace @enzo/server` and kept in the repo.** The server applies them with `runMigrations` at start, before it listens. Never use `drizzle-kit push`, and never edit a migration that has been merged: add a new one. The command also works in a git worktree with no packages, so install nothing for it: `scripts/db-generate.mjs` then runs the `drizzle-kit` of the repo's main folder on the worktree's schema. It refuses, and writes nothing, when the main folder has no `drizzle-kit`, or another version than the one that the worktree's `package.json` pins.
- **Your migration must be the newest.** Drizzle applies only migrations newer than the last one a database has had, so one merged late with an older time is skipped. After updating your branch from main, if main gained a migration, delete your own migration file, its snapshot and its line in `meta/_journal.json`, and generate it again. `runMigrations` refuses to start when one was skipped.
- **To change a column, Drizzle rebuilds the table,** and dropping the old table would delete the rows that point at it. `runMigrations` turns foreign keys off while migrations run, checks every reference afterwards, and turns them on again. Never run a migration any other way, and read each generated file before committing it.
- **Close the database in an `onClose` hook,** so a clean stop finishes writing the WAL file.
- **Back up with the driver's `backup()`,** never by copying the file, which can catch it halfway through a write.
- **The database path comes from the environment and points outside the repo.**

## Jobs

- **A job is a plain function,** such as `runCatchUp(db, now)`, listed in `jobs/index.ts` with a name. It has no timers inside and is tested by calling it with a made-up `now`.
- **Every job is a catch-up.** It works out what is due as of `now`, and does all of it in order, one day or one period at a time. Running it twice changes nothing the second time. Starting the server after three days off and the stroke of midnight are then the same code.
- **`index.ts` runs the jobs once before it listens, and the scheduler in `jobs/` runs them again every minute.** It needs no cron package. `buildApp` never starts it, so no test has a timer running.
- **A route never counts on a job having run.** The tick can be up to a minute late, and later after the computer slept. A route decides whether a day is frozen from `now` and the rule in `shared`, never from whether a snapshot row exists. A route whose answer depends on carry-over or on a saved snapshot calls the same catch-up, `runCatchUp`, first, and so does every route that changes a task, a deliverable, a goal, a work session, a stress rating, a stress contributor or the hours target.
- **Work out what is due from the data itself where it can be,** such as the newest snapshot saved or the tasks dated before today. Use `app_meta` only when nothing in the data says how far a job has got, and then write the marker in the same transaction as the work. A job does nothing when the clock has gone backwards past its last work.
- **Do the database work of a job without `await`.** Only a job that must wait on something else, such as the nightly backup, is `async`.
- **A job that fails is logged and tried again on the next tick.** It must not stop the server.

## Safe without a sign-in

Enzo has no accounts, so the network is its lock. A web page open in the same browser can still send requests to a local server, so these rules matter even on `127.0.0.1`.

- **Listen on `127.0.0.1` unless `ENZO_HOST` says otherwise,** and only ever on a private network address. `readConfig` refuses `0.0.0.0`, because any device on the network could then read and write everything.
- **Check the `Host` header on every request** in a root `onRequest` hook, against an exact list: `localhost`, `127.0.0.1`, and the names the Mac Studio is reached by. Refuse anything else with 403. This is what stops a DNS rebinding attack.
- **When a request carries an `Origin` header, its host and port must be the ones in the `Host` header.** So a page loaded from Enzo can call the API, and a page from another site, or from another port on the same computer, can't. In development Vite passes its own address on as the host, so this holds there too.
- **No other site may show Enzo in a frame.** `app.ts` sends `frame-ancestors 'none'` on every answer.
- **Don't register `@fastify/cors`.** The web app is served from the same address as the API, so nothing needs it.
- **Accept JSON bodies only.** Remove Fastify's built-in `text/plain` parser, because a page on another site can send plain text without the browser asking first. Keep the default 1 MiB body limit. The one exception is `POST /api/transcriptions`, which takes only `audio/wav`, up to 4 MB. A browser asks first before it sends that from another site.
- **Never build a file path from request input.**

## Logging and stopping

- **Use Fastify's logger, and `request.log` inside a request.** `index.ts` turns it on, and tests leave it off. No `console.log` outside `index.ts` and the files named `cli.ts`, in `agent/`, `seed/` and `ai/askTests/`.
- **Don't log request bodies.** They hold personal data. The default request log, with the method, path, status and time taken, is enough.
- **The chat logs no question, no answer and no tool's input.** An error's message and stack can hold them, so for an unexpected error it logs only the tool's name and the error's name and code.
- **A transcription logs no text and no audio.** A run that fails logs its exit code and standard error, and never standard output, which is the text. An error that was thrown logs only its name and code.
- **`index.ts` stops the server with `close-with-grace`,** which calls `app.close()` on a signal or an uncaught error. Fastify then lets requests in flight finish and runs the `onClose` hooks.
- **Whatever starts Enzo on the Mac Studio must run `node --import tsx src/index.ts` itself,** from `apps/server`. A stop signal sent to `npm` or `just` doesn't reach the server, which would leave it running and holding the port. The launchd agent that `just agent-install` makes from `agent/enzo.plist` does this.

## Tests

- **Build a new app for each test with `buildTestApp()`,** which opens a throwaway database in memory, applies the real migrations, uses an empty temporary backup folder unless the test passes its own `backupDir`, and stops the clock at `TEST_NOW` unless the test passes its own `now`. Closing the app removes the backup folder that `buildTestApp()` made, and a test that passes a `backupDir` removes that one itself. Never a mock of the database. A test that must reopen the file uses a temporary folder.
- **Test routes through `app.inject`,** and check the status and the JSON. Close the app at the end.
- **Test `domain` and `jobs` by calling the functions,** with no server at all. Most rules should be covered there, and route tests then check the wiring: a good request, a bad input, a missing row.
- **Pass `now` as a value.** Test midnight, noon, and a server that was off for several days.
- **A test that transcribes passes `buildTestApp` its own `whisper`,** with two made-up files and a stand-in for `run`. Without one, transcription isn't set up.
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

- **`buildApp` takes the folder of built files as `webRoot`** and serves it with `@fastify/static`. Tests leave it out, and a folder with no `index.html` is ignored. The server is then the API alone.
- **Keep all of it in one place in `app.ts`,** registered after the API routes.
- **The web app routes in the browser.** A `GET` for a path outside `/api` that has no file ending gets `index.html`. A missing file, such as a script from an older build, gets a 404, and so does any path under `/api`.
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
