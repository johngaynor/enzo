import { execFileSync } from "node:child_process";

const PYTHON =
  "import json, plistlib, sys; print(json.dumps(plistlib.loads(sys.stdin.buffer.read())))";

/** For tests. Reads a property list with a real parser, which refuses one that isn't valid. */
export function parsePlist(text: string): unknown {
  const options = { input: text, encoding: "utf8", stdio: "pipe" } as const;
  const json =
    process.platform === "darwin"
      ? execFileSync("plutil", ["-convert", "json", "-o", "-", "-"], options)
      : execFileSync("python3", ["-c", PYTHON], options);
  return JSON.parse(json);
}
