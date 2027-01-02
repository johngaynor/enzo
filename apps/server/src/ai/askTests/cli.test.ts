import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";

// Each case starts a Node of its own, which takes longer than most tests.
const TIMEOUT_MS = 30_000;

const serverDir = fileURLToPath(new URL("../../..", import.meta.url));

/** Runs the real file as `just ask-tests` does, with a made-up home folder that has no usable key. */
function runCli(home: string, settings: Record<string, string>) {
  const { PATH, TMPDIR } = process.env;
  return spawnSync(process.execPath, ["--import", "tsx", "src/ai/askTests/cli.ts"], {
    cwd: serverDir,
    encoding: "utf8",
    env: { PATH, TMPDIR, HOME: home, ...settings },
  });
}

it.each<{
  what: string;
  prepare?: (home: string) => void;
  settings?: Record<string, string>;
  line: (keyFile: string) => string;
}>([
  {
    what: "there is no key file",
    line: (keyFile) =>
      `There is no Anthropic key, so nothing was asked. Put one in ${keyFile}, as the README says.\n`,
  },
  {
    what: "the key file is empty",
    prepare: (home) => {
      mkdirSync(join(home, ".enzo"));
      writeFileSync(join(home, ".enzo", "anthropic-key"), "");
    },
    line: (keyFile) =>
      `The chat uses the stand-in, because the Anthropic key file can't be used: ${keyFile}\n`,
  },
  {
    what: "ENZO_ASK_MODEL is empty and there is no key file",
    settings: { ENZO_ASK_MODEL: "" },
    line: (keyFile) =>
      `There is no Anthropic key, so nothing was asked. Put one in ${keyFile}, as the README says.\n`,
  },
  // No case may name a local model too: the real oMLX on this Mac could then be asked.
  {
    what: "ENZO_LOCAL_MODEL names no model to ask",
    settings: { ENZO_ASK_MODEL: "local" },
    line: () =>
      "ENZO_LOCAL_MODEL names no model, so nothing was asked. Set it to the id that oMLX lists.\n",
  },
  {
    what: "ENZO_ASK_MODEL is something else",
    settings: { ENZO_ASK_MODEL: "claude" },
    line: () => 'ENZO_ASK_MODEL can only be "local" or empty, so nothing was asked.\n',
  },
  {
    what: "a setting isn't valid",
    settings: { ENZO_ANTHROPIC_KEY_FILE: "anthropic-key" },
    line: () =>
      "Enzo can't start because a setting isn't valid. ENZO_ANTHROPIC_KEY_FILE must be a full path, starting from the top folder.\n",
  },
])(
  "asks nothing, says why on one line and makes nothing when $what",
  ({ prepare, settings = {}, line }) => {
    const home = mkdtempSync(join(tmpdir(), "enzo-ask-"));
    prepare?.(home);
    const before = readdirSync(home, { recursive: true });
    const ran = runCli(home, settings);

    expect(ran.stderr).toBe(line(join(home, ".enzo", "anthropic-key")));
    expect(ran.stdout).toBe("");
    expect(ran.status).toBe(1);
    expect(readdirSync(home, { recursive: true })).toEqual(before);
  },
  TIMEOUT_MS,
);
