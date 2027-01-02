import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readConfig } from "./config.ts";

const home = join("/", "made-up", "home");

describe("readConfig", () => {
  it("listens on this computer only and keeps its data outside the repo by default", () => {
    const config = readConfig({}, home);

    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(4317);
    expect(config.databasePath).toBe(join(home, ".enzo", "enzo.db"));
    expect(config.backupDir).toBe(join(home, ".enzo", "backups"));
    expect(config.allowedHosts).toEqual(["localhost", "127.0.0.1", "[::1]"]);
    expect(config.anthropicKeyFile).toBe(join(home, ".enzo", "anthropic-key"));
    expect(config.anthropicModel).toBe("claude-sonnet-5-6");
  });

  it("treats an empty setting as not set", () => {
    const config = readConfig(
      {
        ENZO_HOST: "",
        ENZO_PORT: " ",
        ENZO_DATA_DIR: "",
        ENZO_BACKUP_DIR: "",
        ENZO_ANTHROPIC_KEY_FILE: "",
        ENZO_ANTHROPIC_MODEL: "",
      },
      home,
    );

    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(4317);
    expect(config.databasePath).toBe(join(home, ".enzo", "enzo.db"));
    expect(config.backupDir).toBe(join(home, ".enzo", "backups"));
    expect(config.anthropicKeyFile).toBe(join(home, ".enzo", "anthropic-key"));
    expect(config.anthropicModel).toBe("claude-sonnet-5-6");
  });

  it("takes the model's name and the key file that are set, or looks in the data folder", () => {
    const keyFile = join("/", "made-up", "keys", "anthropic");
    const dataDir = join("/", "made-up", "data");
    const config = readConfig(
      {
        ENZO_DATA_DIR: dataDir,
        ENZO_ANTHROPIC_KEY_FILE: keyFile,
        ENZO_ANTHROPIC_MODEL: "made-up-model",
      },
      home,
    );

    expect(config.anthropicKeyFile).toBe(keyFile);
    expect(config.anthropicModel).toBe("made-up-model");
    expect(readConfig({ ENZO_DATA_DIR: dataDir }, home).anthropicKeyFile).toBe(
      join(dataDir, "anthropic-key"),
    );
  });

  it.each([
    { id: "made-up/id", name: "Gemma", called: "Gemma" },
    { id: "made-up/id", name: undefined, called: "made-up/id" },
    { id: "made-up/id", name: " ", called: "made-up/id" },
    { id: undefined, name: undefined, called: undefined },
    { id: " ", name: "Gemma", called: undefined },
  ])("calls the local model $called for the id '$id' and the name '$name'", (row) => {
    const env = { ENZO_LOCAL_MODEL: row.id, ENZO_LOCAL_MODEL_NAME: row.name };
    expect(readConfig(env, home).localModel?.name).toBe(row.called);
  });

  it.each([
    { set: "made-up/id", url: undefined, address: "http://127.0.0.1:8000" },
    { set: "made-up/id", url: " ", address: "http://127.0.0.1:8000" },
    { set: "made-up/id", url: "http://localhost:8123/v1/", address: "http://localhost:8123" },
    { set: "made-up/id", url: "http://[::1]:8123", address: "http://[::1]:8123" },
    { set: "made-up/id", url: "https://localhost:8123", address: "https://localhost:8123" },
    { set: undefined, url: undefined, address: undefined },
    { set: " ", url: undefined, address: undefined },
    { set: undefined, url: "http://localhost:8123", address: undefined },
  ])("gives the local model '$set' at '$url' the address $address", ({ set, url, address }) => {
    const config = readConfig({ ENZO_LOCAL_MODEL: set, ENZO_LOCAL_MODEL_URL: url }, home);

    const keyFile = join(home, ".enzo", "local-model-key");
    expect(config.localModel).toEqual(address && { id: set, name: set, address, keyFile });
  });

  it.each([
    { what: "nothing is set", env: {}, keyFile: join(home, ".enzo", "local-model-key") },
    {
      what: "the setting is empty",
      env: { ENZO_LOCAL_MODEL_KEY_FILE: " " },
      keyFile: join(home, ".enzo", "local-model-key"),
    },
    {
      what: "only the data folder is set",
      env: { ENZO_DATA_DIR: join("/", "made-up", "data") },
      keyFile: join("/", "made-up", "data", "local-model-key"),
    },
    {
      what: "the file is named",
      env: {
        ENZO_DATA_DIR: join("/", "made-up", "data"),
        ENZO_LOCAL_MODEL_KEY_FILE: join("/", "made-up", "keys", "omlx"),
      },
      keyFile: join("/", "made-up", "keys", "omlx"),
    },
  ])("looks for the local model's key in $keyFile when $what", ({ env, keyFile }) => {
    const config = readConfig({ ENZO_LOCAL_MODEL: "made-up/id", ...env }, home);

    expect(config.localModel?.keyFile).toBe(keyFile);
  });

  it("takes the paths of whisper.cpp and its model, which have no default", () => {
    const bin = join("/", "made-up", "bin", "whisper-cli");
    const model = join("/", "made-up", "models", "model.bin");
    const set = readConfig({ ENZO_WHISPER_BIN: bin, ENZO_WHISPER_MODEL: model }, home);
    const unset = readConfig({ ENZO_WHISPER_BIN: "" }, home);

    expect([set.whisperBin, set.whisperModel]).toEqual([bin, model]);
    expect([unset.whisperBin, unset.whisperModel]).toEqual([undefined, undefined]);
  });

  it("keeps the backups in the folder that is named, wherever the data folder is", () => {
    const copies = join("/", "made-up", "other-drive", "copies");
    const otherData = join("/", "made-up", "data");
    const cases: Array<[string | undefined, string]> = [
      [undefined, join(home, ".enzo", "enzo.db")],
      [otherData, join(otherData, "enzo.db")],
    ];
    for (const [dataDir, databasePath] of cases) {
      const config = readConfig({ ENZO_DATA_DIR: dataDir, ENZO_BACKUP_DIR: copies }, home);

      expect(config.backupDir, `ENZO_DATA_DIR=${dataDir}`).toBe(copies);
      expect(config.databasePath, `ENZO_DATA_DIR=${dataDir}`).toBe(databasePath);
    }
  });

  it("gives development its own address and data folder, whatever the shell has set", () => {
    const { scripts } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { scripts: { dev: string } };
    // Runs the real script, with a `tsx` that only prints the settings it was given.
    const fakeTsx = `tsx() { printf '%s\\n' "$ENZO_DATA_DIR" "$ENZO_BACKUP_DIR" "$ENZO_HOST" "$ENZO_PORT" "$ENZO_ANTHROPIC_KEY_FILE" "$ENZO_LOCAL_MODEL_KEY_FILE"; }`;
    const printed = execFileSync("/bin/sh", ["-c", `${fakeTsx}\n${scripts.dev}`], {
      encoding: "utf8",
      env: {
        HOME: home,
        ENZO_DATA_DIR: join("/", "made-up", "real-data"),
        ENZO_BACKUP_DIR: join("/", "made-up", "other-drive", "copies"),
        ENZO_HOST: "100.64.0.7",
        ENZO_PORT: "8080",
        ENZO_ANTHROPIC_KEY_FILE: join("/", "made-up", "real-key"),
        ENZO_LOCAL_MODEL_KEY_FILE: join("/", "made-up", "real-local-key"),
      },
    });
    const [
      ENZO_DATA_DIR,
      ENZO_BACKUP_DIR,
      ENZO_HOST,
      ENZO_PORT,
      ENZO_ANTHROPIC_KEY_FILE,
      ENZO_LOCAL_MODEL_KEY_FILE,
    ] = printed.split("\n");
    const config = readConfig(
      {
        ENZO_DATA_DIR,
        ENZO_BACKUP_DIR,
        ENZO_HOST,
        ENZO_PORT,
        ENZO_ANTHROPIC_KEY_FILE,
        ENZO_LOCAL_MODEL_KEY_FILE,
        // Without a local model the config has no path for its key.
        ENZO_LOCAL_MODEL: "made-up/id",
      },
      home,
    );

    expect(config.databasePath).toBe(join(home, ".enzo-dev", "enzo.db"));
    expect(config.backupDir).toBe(join(home, ".enzo-dev", "backups"));
    expect(config.anthropicKeyFile).toBe(join(home, ".enzo-dev", "anthropic-key"));
    expect(config.localModel?.keyFile).toBe(join(home, ".enzo-dev", "local-model-key"));
    expect(config.host).toBe("127.0.0.1");
    expect(config.port).toBe(4318);

    // The web app's proxy must reach this same server. Read as text, since server never imports web.
    // It must also keep the Host that the browser sent, or the host check refuses every write.
    // Vite changes the Host of a proxy that is only an address, so this takes no other form.
    const viteConfig = readFileSync(new URL("../../web/vite.config.ts", import.meta.url), "utf8");
    const proxied = /"\/api": \{ target: "([^"]+)", changeOrigin: false \}/.exec(viteConfig)?.[1];
    expect(proxied).toBe(`http://${config.host}:${config.port}`);
  });

  it("adds the listening address and the extra names to the allowed hosts", () => {
    const config = readConfig(
      {
        ENZO_HOST: "100.64.0.7",
        ENZO_PORT: "8080",
        ENZO_DATA_DIR: join("/", "made-up", "data"),
        ENZO_ALLOWED_HOSTS: "Studio.Example-Net.ts.net, studio",
      },
      home,
    );

    expect(config.port).toBe(8080);
    expect(config.databasePath).toBe(join("/", "made-up", "data", "enzo.db"));
    expect(config.backupDir).toBe(join("/", "made-up", "data", "backups"));
    expect(config.allowedHosts).toEqual([
      "localhost",
      "127.0.0.1",
      "[::1]",
      "100.64.0.7",
      "studio.example-net.ts.net",
      "studio",
    ]);
    expect(config.extraHosts).toEqual(["studio.example-net.ts.net", "studio"]);
  });

  it("puts brackets round an IPv6 address, as a Host header has them", () => {
    const config = readConfig({ ENZO_HOST: "fd7a:115c:a1e0::7" }, home);

    expect(config.host).toBe("fd7a:115c:a1e0::7");
    expect(config.allowedHosts).toContain("[fd7a:115c:a1e0::7]");
  });

  it("refuses to listen on every address", () => {
    expect(() => readConfig({ ENZO_HOST: "0.0.0.0" }, home)).toThrow(/ENZO_HOST/);
    expect(() => readConfig({ ENZO_HOST: "::" }, home)).toThrow(/ENZO_HOST/);
  });

  it("stops with a message that names the bad setting", () => {
    const bad: Array<[string, string]> = [
      ["ENZO_PORT", "seventy"],
      ["ENZO_PORT", "70000"],
      ["ENZO_PORT", "0x50"],
      ["ENZO_PORT", "1e3"],
      ["ENZO_LOG_LEVEL", "loud"],
      ["ENZO_DATA_DIR", "data"],
      ["ENZO_DATA_DIR", "~/.enzo"],
      ["ENZO_BACKUP_DIR", "backups"],
      ["ENZO_BACKUP_DIR", "~/backups"],
      ["ENZO_ANTHROPIC_KEY_FILE", "~/anthropic-key"],
      ["ENZO_LOCAL_MODEL_KEY_FILE", "~/local-model-key"],
      ["ENZO_LOCAL_MODEL_URL", "http://example.com"],
      ["ENZO_LOCAL_MODEL_URL", "http://127.0.0.1@example.com"],
      ["ENZO_LOCAL_MODEL_URL", "http://localhost.example.com"],
      ["ENZO_LOCAL_MODEL_URL", "http://0.0.0.0:8000"],
      ["ENZO_LOCAL_MODEL_URL", "ftp://localhost"],
      ["ENZO_LOCAL_MODEL_URL", "localhost:8123"],
      ["ENZO_LOCAL_MODEL_URL", "8123"],
      ["ENZO_WHISPER_BIN", "whisper-cli"],
      ["ENZO_WHISPER_MODEL", "~/models/model.bin"],
      ["ENZO_ALLOWED_HOSTS", "studio:4317"],
      ["ENZO_ALLOWED_HOSTS", "http://studio.example"],
      ["ENZO_HOST", "studio.example:4317"],
    ];
    for (const [name, value] of bad) {
      expect(() => readConfig({ [name]: value }, home), `${name}=${value}`).toThrow(name);
    }
  });
});
