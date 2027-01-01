import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentFile } from "./agentFile.ts";

const PYTHON =
  "import json, plistlib, sys; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))";

/** Reads a property list with a real parser, which refuses one that isn't valid. */
function parsePlist(text: string): unknown {
  const options = { input: text, encoding: "utf8" } as const;
  const json =
    process.platform === "darwin"
      ? execFileSync("plutil", ["-convert", "json", "-o", "-", "-"], options)
      : execFileSync("python3", ["-c", PYTHON], options);
  return JSON.parse(json);
}

describe("agentFile", () => {
  it("is a valid property list that runs the server, whatever is in the paths", () => {
    const home = join("/", "made-up", "Sam & Alex");
    const repoDir = join("/", "made-up", "code <old> $& new", "enzo");
    const nodePath = join("/", "made-up", "tools & more", "bin", "node");

    expect(parsePlist(agentFile({ home, repoDir, nodePath }))).toEqual({
      Label: "local.enzo.server",
      ProgramArguments: [nodePath, "--import", "tsx", "src/index.ts"],
      WorkingDirectory: join(repoDir, "apps", "server"),
      EnvironmentVariables: { ENZO_DATA_DIR: join(home, ".enzo") },
      RunAtLoad: true,
      KeepAlive: true,
      ExitTimeOut: 20,
      StandardOutPath: join(home, ".enzo", "enzo.log"),
      StandardErrorPath: join(home, ".enzo", "enzo.log"),
    });
  });
});
