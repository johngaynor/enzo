import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agentFile } from "./agentFile.ts";
import { parsePlist } from "./parsePlist.ts";

describe("agentFile", () => {
  it("is a valid property list that runs the server, whatever is in the paths and settings", () => {
    const home = join("/", "made-up", "Sam & Alex");
    const repoDir = join("/", "made-up", "code <old> $& new", "enzo");
    const nodePath = join("/", "made-up", "tools & more", "bin", "node");
    const settings = {
      ENZO_HOST: "100.64.0.7",
      ENZO_PORT: "8080",
      ENZO_ALLOWED_HOSTS: "studio.example-net.ts.net, studio",
      ENZO_BACKUP_DIR: join("/", "made-up", "copies & <old> $& {{node}}"),
      ENZO_LOG_LEVEL: "debug",
      ENZO_ANTHROPIC_KEY_FILE: join("/", "made-up", "keys", "anthropic"),
      ENZO_ANTHROPIC_MODEL: "made-up-model",
      ENZO_LOCAL_MODEL: "made-up/id",
      ENZO_LOCAL_MODEL_NAME: "Made & up",
      ENZO_LOCAL_MODEL_URL: "http://localhost:8123",
      ENZO_LOCAL_MODEL_KEY_FILE: join("/", "made-up", "keys", "omlx"),
      ENZO_WHISPER_BIN: join("/", "made-up", "bin", "whisper-cli"),
      ENZO_WHISPER_MODEL: join("/", "made-up", "models & more", "model.bin"),
    };

    expect(parsePlist(agentFile({ home, repoDir, nodePath, settings }))).toEqual({
      Label: "local.enzo.server",
      ProgramArguments: [nodePath, "--import", "tsx", "src/index.ts"],
      WorkingDirectory: join(repoDir, "apps", "server"),
      EnvironmentVariables: { ENZO_DATA_DIR: join(home, ".enzo"), ...settings },
      RunAtLoad: true,
      KeepAlive: true,
      ExitTimeOut: 20,
      StandardOutPath: join(home, ".enzo", "enzo.log"),
      StandardErrorPath: join(home, ".enzo", "enzo.log"),
    });
  });
});
