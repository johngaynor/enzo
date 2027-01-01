import { execFileSync, spawnSync } from "node:child_process";
import {
  appendFileSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Each case starts git, npm and a Node of its own, which takes longer than most tests.
const TIMEOUT_MS = 30_000;

const repo = fileURLToPath(new URL("../../../..", import.meta.url));
const migrationsPath = "apps/server/src/db/migrations";
const journalPath = `${migrationsPath}/meta/_journal.json`;

const serverPackage = JSON.parse(readFileSync(join(repo, "apps/server/package.json"), "utf8"));
const pinned: string = serverPackage.devDependencies["drizzle-kit"];

/** A main folder and a git worktree of it, which holds what the command needs and no packages. */
function makeWorktree() {
  // macOS links its temporary folder, and git prints the real path.
  const base = realpathSync(mkdtempSync(join(tmpdir(), "enzo-generate-")));
  const [home, main, worktree] = [join(base, "home"), join(base, "main"), join(base, "worktree")];
  mkdirSync(home);
  mkdirSync(main);

  // vitest was started by npm, which put the repo's own drizzle-kit on the PATH.
  const path = (process.env.PATH ?? "")
    .split(delimiter)
    .filter((entry) => !/node_modules\/\.bin\/?$/.test(entry))
    .join(delimiter);
  const env = {
    PATH: path,
    TMPDIR: process.env.TMPDIR,
    HOME: home,
    // Keeps npm from asking its registry for a newer npm.
    npm_config_update_notifier: "false",
  };

  const git = (...args: string[]) => execFileSync("git", args, { cwd: main, env, stdio: "pipe" });
  const author = ["-c", "user.name=Made Up", "-c", "user.email=made-up@example.com"];
  git("init");
  git(...author, "-c", "commit.gpgsign=false", "commit", "--allow-empty", "-m", "Made up");
  git("worktree", "add", worktree);

  for (const copied of [
    "package.json",
    "scripts",
    "apps/server/package.json",
    "apps/server/drizzle.config.ts",
    "apps/server/src/db/schema.ts",
    migrationsPath,
  ]) {
    cpSync(join(repo, copied), join(worktree, copied), { recursive: true });
  }

  return {
    base,
    main,
    worktree,
    /** Runs the exact command that hive.yaml lets an agent run. */
    runCommand: () =>
      spawnSync("npm", ["run", "db:generate", "--workspace", "@enzo/server"], {
        cwd: worktree,
        encoding: "utf8",
        env,
      }),
  };
}

/** Puts a stand-in drizzle-kit in a folder, which writes its arguments to `marker` when it runs. */
function addStandIn(folder: string, version: string, marker: string): void {
  const modules = join(folder, "node_modules");
  mkdirSync(join(modules, "drizzle-kit"), { recursive: true });
  mkdirSync(join(modules, ".bin"));
  writeFileSync(join(modules, "drizzle-kit", "package.json"), JSON.stringify({ version }));
  writeFileSync(join(modules, ".bin", "drizzle-kit"), `#!/bin/sh\necho "$@" > "${marker}"\n`, {
    mode: 0o755,
  });
}

const readJournal = (worktree: string) => readFileSync(join(worktree, journalPath), "utf8");
const listFiles = (folder: string) => readdirSync(folder, { recursive: true }).sort();

describe("npm run db:generate", () => {
  it(
    "writes the migration in a worktree with no packages, with those of the main folder",
    () => {
      const { main, worktree, runCommand } = makeWorktree();
      symlinkSync(join(repo, "node_modules"), join(main, "node_modules"));
      appendFileSync(
        join(worktree, "apps/server/src/db/schema.ts"),
        '\nexport const madeUpThings = sqliteTable("made_up_things", { id: id() });\n',
      );
      const migrations = join(worktree, migrationsPath);
      const before = readdirSync(migrations);
      const entriesBefore = JSON.parse(readJournal(worktree)).entries;

      const ran = runCommand();

      expect(ran.status, ran.stderr).toBe(0);
      const added = readdirSync(migrations).filter((name) => !before.includes(name));
      expect(added).toEqual([expect.stringMatching(/\.sql$/)]);
      const sql = readFileSync(join(migrations, String(added[0])), "utf8");
      expect(sql.match(/CREATE TABLE `\w+`/g)).toEqual(["CREATE TABLE `made_up_things`"]);
      expect(JSON.parse(readJournal(worktree)).entries).toHaveLength(entriesBefore.length + 1);
    },
    TIMEOUT_MS,
  );

  it(
    "uses the worktree's own drizzle-kit when it has one",
    () => {
      const { base, main, worktree, runCommand } = makeWorktree();
      addStandIn(main, pinned, join(base, "main-ran"));
      addStandIn(worktree, pinned, join(base, "worktree-ran"));

      const ran = runCommand();

      expect(ran.status, ran.stderr).toBe(0);
      expect(readFileSync(join(base, "worktree-ran"), "utf8")).toBe("generate\n");
      expect(existsSync(join(base, "main-ran"))).toBe(false);
    },
    TIMEOUT_MS,
  );

  it.each([
    {
      name: "no node_modules",
      prepare: () => {},
      line: (main: string) =>
        `db:generate: this worktree has no drizzle-kit, and the main folder ${main} has no node_modules. Run "just install" there first.`,
    },
    {
      name: "no drizzle-kit in its node_modules",
      prepare: (main: string) => mkdirSync(join(main, "node_modules")),
      line: (main: string) =>
        `db:generate: this worktree has no drizzle-kit, and neither has node_modules in the main folder ${main}. Run "just install" there first.`,
    },
    {
      name: "a drizzle-kit of another version",
      prepare: (main: string, marker: string) => addStandIn(main, "0.0.1", marker),
      line: (main: string) =>
        `db:generate: the main folder ${main} has drizzle-kit 0.0.1, and this worktree pins ${pinned}. Install the packages in this worktree, or bring the main folder to the same version.`,
    },
  ])(
    "refuses and writes nothing when the main folder has $name",
    ({ prepare, line }) => {
      const { base, main, worktree, runCommand } = makeWorktree();
      const marker = join(base, "main-ran");
      prepare(main, marker);
      const filesBefore = listFiles(worktree);
      const journalBefore = readJournal(worktree);

      const ran = runCommand();

      expect(ran.status).not.toBe(0);
      // npm adds lines of its own.
      expect(ran.stderr.split("\n")).toContain(line(main));
      expect(existsSync(marker)).toBe(false);
      expect(listFiles(worktree)).toEqual(filesBefore);
      expect(readJournal(worktree)).toBe(journalBefore);
    },
    TIMEOUT_MS,
  );
});
