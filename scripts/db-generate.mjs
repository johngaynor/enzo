// What `npm run db:generate --workspace @enzo/server` runs: `drizzle-kit generate`,
// also in a git worktree with no packages, which borrows those of the repo's
// main folder. It imports only Node's own modules, since nothing else may be
// installed. npm starts it in apps/server.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";

function refuse(reason) {
  console.error(`db:generate: ${reason}`);
  process.exit(1);
}

const readJson = (path) => JSON.parse(readFileSync(path, "utf8"));
const kitFile = (modules) => join(modules, "drizzle-kit", "package.json");

/** Runs the drizzle-kit of one node_modules on the current folder, and ends as it ends. */
function generate(modules, env) {
  const args = ["generate", ...process.argv.slice(2)];
  const ran = spawnSync(join(modules, ".bin", "drizzle-kit"), args, { env, stdio: "inherit" });
  if (ran.error) {
    refuse(`drizzle-kit didn't start: ${ran.error.message}`);
  }
  process.exit(ran.status ?? 1);
}

/** The node_modules of the repo's main folder, once it is sure to hold the pinned drizzle-kit. */
function mainFolderModules() {
  const git = spawnSync("git", ["rev-parse", "--git-common-dir"], { encoding: "utf8" });
  if (git.status !== 0) {
    refuse("this worktree has no drizzle-kit, and git can't say where the main folder is.");
  }
  const main = dirname(resolve(git.stdout.trim()));
  const modules = join(main, "node_modules");
  if (!existsSync(modules)) {
    refuse(
      `this worktree has no drizzle-kit, and the main folder ${main} has no node_modules. Run "just install" there first.`,
    );
  }
  if (!existsSync(kitFile(modules))) {
    refuse(
      `this worktree has no drizzle-kit, and neither has node_modules in the main folder ${main}. Run "just install" there first.`,
    );
  }
  const found = readJson(kitFile(modules)).version;
  const pinned = readJson("package.json").devDependencies["drizzle-kit"];
  if (found !== pinned) {
    refuse(
      `the main folder ${main} has drizzle-kit ${found}, and this worktree pins ${pinned}. Install the packages in this worktree, or bring the main folder to the same version.`,
    );
  }
  return modules;
}

const ownModules = resolve("../../node_modules");
if (existsSync(kitFile(ownModules))) {
  generate(ownModules, process.env);
} else {
  const modules = mainFolderModules();
  // drizzle-kit loads drizzle.config.ts and the schema with `require`, which
  // finds no packages from this worktree unless NODE_PATH says where they are.
  generate(modules, { ...process.env, NODE_PATH: modules });
}
