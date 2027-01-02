import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorSchema, ChatStatusSchema, SettingSchema } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { z } from "zod";
import { readEveryTable } from "../db/export.ts";
import { saveHoursTarget } from "../db/hoursTargets.ts";
import { runMigrations } from "../db/migrate.ts";
import { type Db, openDatabase } from "../db/open.ts";
import { addStressContributor, updateStressContributor } from "../db/stressContributors.ts";
import { addStressRating } from "../db/stressRatings.ts";
import { addWorkSession } from "../db/workSessions.ts";
import { buildTestApp } from "../testApp.ts";

/** The rows that are really saved, without the defaults that a read fills in. */
function savedRows(db: Db): unknown[] {
  return db.$client.prepare("select name, value from settings").all();
}

/** Every setting as it is until John changes it. */
const DEFAULTS = [
  { name: "show-carry-over-count", value: "on" },
  { name: "use-ai", value: "on" },
  { name: "show-work", value: "on" },
  { name: "show-mentals", value: "on" },
  { name: "ai-monthly-limit", value: "off" },
  { name: "chat-model", value: "claude-sonnet-5-6" },
];

describe("GET /api/settings", () => {
  it("gives the default on a new database, and saves nothing", async () => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({ method: "GET", url: "/api/settings" });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual(DEFAULTS);
    expect(savedRows(db)).toEqual([]);
    await app.close();
  });
});

describe("PUT /api/settings/:name", () => {
  const onOff = [
    ["off", "off"],
    ["on", "on"],
  ];
  it.each([
    { name: "show-carry-over-count", values: onOff },
    { name: "use-ai", values: onOff },
    { name: "show-work", values: onOff },
    { name: "show-mentals", values: onOff },
    {
      name: "ai-monthly-limit",
      // An amount is saved in its plain form.
      values: [
        ["5.00", "5"],
        ["0.01", "0.01"],
        ["off", "off"],
      ],
    },
    {
      name: "chat-model",
      values: [
        ["claude-haiku-5-5", "claude-haiku-5-5"],
        ["claude-opus-5-6", "claude-opus-5-6"],
        ["claude-sonnet-5-6", "claude-sonnet-5-6"],
      ],
    },
  ])("saves a value of $name alone, and replaces it later", async ({ name, values }) => {
    const { app } = await buildTestApp();

    for (const [value, plain] of values) {
      const setting = { name, value: plain };
      const saved = await app.inject({
        method: "PUT",
        url: `/api/settings/${name}`,
        payload: { value },
      });
      expect(saved.statusCode).toBe(200);
      expect(saved.json()).toEqual(setting);

      const read = await app.inject({ method: "GET", url: "/api/settings" });
      expect(read.statusCode).toBe(200);
      expect(read.json()).toEqual(DEFAULTS.map((each) => (each.name === name ? setting : each)));
    }
    await app.close();
  });

  it("keeps all work when the Work area goes off and on again, also a session that runs", async () => {
    let now = new Date(2027, 2, 10, 9, 0);
    const { app, db } = await buildTestApp({ now: () => now });
    const at = (hour: number) => new Date(2027, 2, 10, hour, 0).toISOString();
    addWorkSession(db, { startedAt: at(6), endedAt: at(8) });
    const running = addWorkSession(db, { startedAt: at(9), endedAt: null });
    saveHoursTarget(db, { hoursPerWeek: 40, appliesFrom: "2027-03-08" });
    const stress = { level: 4, note: "Three calls in a row", adding: [1], relieving: [2] };
    addStressRating(db, stress, at(8));
    const withoutSettings = () => ({ ...readEveryTable(db), settings: [] });
    const before = withoutSettings();

    for (const value of ["off", "on"]) {
      const url = "/api/settings/show-work";
      const saved = await app.inject({ method: "PUT", url, payload: { value } });
      expect(saved.statusCode).toBe(200);
      expect(withoutSettings()).toEqual(before);
    }

    now = new Date(2027, 2, 10, 10, 0);
    const ended = await app.inject({ method: "POST", url: "/api/work-sessions/clock-out" });
    expect(ended.json()).toEqual({ ...running, endedAt: at(10) });
    await app.close();
  });

  it("keeps every check-in when Mentals goes off and on again, also one with a removed contributor", async () => {
    const { app, db } = await buildTestApp();
    const at = (hour: number) => new Date(2027, 2, 10, hour, 0).toISOString();
    const commute = addStressContributor(db, "Commute");
    const early = { level: 4, note: "A late train", adding: [commute.id, 1], relieving: [2] };
    addStressRating(db, early, at(7));
    updateStressContributor(db, commute.id, { removedAt: at(8) });
    addStressRating(db, { level: 2, note: null, adding: [], relieving: [3] }, at(9));
    addWorkSession(db, { startedAt: at(8), endedAt: null });
    const withoutSettings = () => ({ ...readEveryTable(db), settings: [] });
    const before = withoutSettings();
    expect(before.stressRatings).toHaveLength(2);
    expect(before.stressRatingContributors).toHaveLength(4);
    expect(before.stressContributors.filter(({ removedAt }) => removedAt !== null)).toHaveLength(1);

    for (const value of ["off", "on"]) {
      const url = "/api/settings/show-mentals";
      const saved = await app.inject({ method: "PUT", url, payload: { value } });
      expect(saved.statusCode).toBe(200);
      expect(withoutSettings()).toEqual(before);
    }
    await app.close();
  });

  it.each([
    ["a limit that is on", "ai-monthly-limit", { value: "on" }, "/value"],
    ["a limit of nothing", "ai-monthly-limit", { value: "0" }, "/value"],
    ["a value that is neither on nor off", "show-carry-over-count", { value: "yes" }, "/value"],
    ["a value that isn't text", "show-carry-over-count", { value: true }, "/value"],
    ["a model that isn't text", "chat-model", { value: 5 }, "/value"],
    ["no value", "show-carry-over-count", {}, "/value"],
    ["a name that isn't a setting", "week-starts-on", { value: "on" }, "/name"],
  ])("refuses %s, and saves nothing", async (_what, name, payload, path) => {
    const { app, db } = await buildTestApp();
    const response = await app.inject({ method: "PUT", url: `/api/settings/${name}`, payload });

    expect(response.statusCode).toBe(400);
    const body = ApiErrorSchema.parse(response.json());
    expect(body.code).toBe("invalid_input");
    expect(body.issues?.[0]?.path).toBe(path);
    expect(savedRows(db)).toEqual([]);
    await app.close();
  });
});

describe("the chat's model", () => {
  const OTHER = "made-up-model";
  const THREE = [
    { id: "claude-sonnet-5-6", name: "Claude Sonnet 5.6" },
    { id: "claude-opus-5-6", name: "Claude Opus 5.6" },
    { id: "claude-haiku-5-5", name: "Claude Haiku 5.5" },
  ];
  const FOUR = [...THREE, { id: OTHER, name: OTHER }];

  /** The path of a file with a made-up key in it. */
  function madeUpKeyFile(): string {
    const keyFile = join(mkdtempSync(join(tmpdir(), "enzo-key-")), "anthropic-key");
    writeFileSync(keyFile, "sk-ant-made-up-key");
    return keyFile;
  }

  const pick = (app: FastifyInstance, value: string) =>
    app.inject({ method: "PUT", url: "/api/settings/chat-model", payload: { value } });

  /** The setting, and what the chat's status says of the model that answers and of the choices. */
  async function modelNow(app: FastifyInstance) {
    const settings = await app.inject({ method: "GET", url: "/api/settings" });
    const status = await app.inject({ method: "GET", url: "/api/chat/status" });
    const { name, models } = ChatStatusSchema.parse(status.json());
    const saved = z.array(SettingSchema).parse(settings.json());
    return { setting: saved.find((each) => each.name === "chat-model")?.value, name, models };
  }

  it("is the configured one until John picks, which is a choice beside the three", async () => {
    const { app, db } = await buildTestApp({ configuredModel: OTHER, keyFile: madeUpKeyFile() });
    expect(await modelNow(app)).toEqual({
      setting: OTHER,
      name: `Claude (${OTHER})`,
      models: FOUR,
    });
    expect(savedRows(db)).toEqual([]);

    for (const id of ["claude-haiku-5-5", OTHER]) {
      expect((await pick(app, id)).statusCode).toBe(200);
      expect(await modelNow(app)).toEqual({ setting: id, name: `Claude (${id})`, models: FOUR });
    }
    await app.close();
  });

  it("stays as picked after a restart, also when the configured one is another by then", async () => {
    const databasePath = join(mkdtempSync(join(tmpdir(), "enzo-settings-")), "enzo.db");
    const keyFile = madeUpKeyFile();
    const start = (configuredModel?: string) => {
      const db = openDatabase(databasePath);
      runMigrations(db);
      return buildTestApp({ db, keyFile, configuredModel });
    };
    const before = await start(OTHER);
    expect((await pick(before.app, OTHER)).statusCode).toBe(200);
    await before.app.close();

    const { app } = await start();
    expect(await modelNow(app)).toEqual({
      setting: OTHER,
      name: `Claude (${OTHER})`,
      models: FOUR,
    });
    expect((await pick(app, OTHER)).statusCode).toBe(200);
    await app.close();
  });

  const GEMMA = {
    id: "made-up/gemma",
    name: "Gemma",
    address: "http://127.0.0.1:8000",
    keyFile: "/made-up/local-model-key",
  };

  it("can be the one on this Mac, which is the last choice, before and after it is picked", async () => {
    const { app, db } = await buildTestApp({ localModel: GEMMA, configuredModel: OTHER });
    const id = "local:made-up/gemma";
    const models = [...FOUR, { id, name: "Gemma", runsOnThisMac: true }];
    expect(await modelNow(app)).toEqual({ setting: OTHER, name: "Scripted stand-in", models });

    const picked = await pick(app, id);
    expect(picked.statusCode).toBe(200);
    expect(picked.json()).toEqual({ name: "chat-model", value: id });
    expect(savedRows(db)).toEqual([{ name: "chat-model", value: id }]);
    expect(await modelNow(app)).toEqual({ setting: id, name: "Local (made-up/gemma)", models });
    await app.close();
  });

  it.each([
    { names: "no local model", localModel: undefined, last: [] },
    {
      names: "another",
      localModel: { ...GEMMA, id: "made-up/other", name: "Other" },
      last: [{ id: "local:made-up/other", name: "Other", runsOnThisMac: true }],
    },
  ])("is the configured one again once the environment names $names", async (row) => {
    const databasePath = join(mkdtempSync(join(tmpdir(), "enzo-settings-")), "enzo.db");
    const keyFile = madeUpKeyFile();
    const start = (localModel: typeof row.localModel) => {
      const db = openDatabase(databasePath);
      runMigrations(db);
      return buildTestApp({ db, keyFile, localModel, configuredModel: OTHER });
    };
    const before = await start(GEMMA);
    expect((await pick(before.app, "local:made-up/gemma")).statusCode).toBe(200);
    await before.app.close();

    const { app } = await start(row.localModel);
    expect(await modelNow(app)).toEqual({
      setting: OTHER,
      name: `Claude (${OTHER})`,
      models: [...FOUR, ...row.last],
    });
    expect((await pick(app, "local:made-up/gemma")).statusCode).toBe(400);
    await app.close();
  });

  it("can't be one that isn't a choice, and then nothing is saved", async () => {
    const { app, db } = await buildTestApp();
    const response = await pick(app, "claude-made-up");

    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({
      error: "Enzo doesn't offer that model.",
      code: "invalid_input",
    });
    expect(savedRows(db)).toEqual([]);
    await app.close();
  });
});
