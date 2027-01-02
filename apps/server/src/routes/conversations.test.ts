import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ApiErrorSchema } from "@enzo/shared";
import type { FastifyInstance } from "fastify";
import { describe, expect, it } from "vitest";
import { createScriptedModel, type ScriptedStep } from "../ai/model/scripted.ts";
import { runMigrations } from "../db/migrate.ts";
import { openDatabase } from "../db/open.ts";
import { buildTestApp, TEST_NOW } from "../testApp.ts";

/** Asks a question through the chat, and waits for the whole answer. */
async function ask(app: FastifyInstance, question: string, conversationId?: number) {
  const payload = { question, conversationId };
  const response = await app.inject({ method: "POST", url: "/api/chat", payload });
  expect(response.statusCode).toBe(200);
}

/** An answer that proposes a task. */
const PROPOSES_A_TASK: ScriptedStep[] = [
  { toolRequests: [{ id: "a", tool: "create_task", input: { title: "Book the physio" } }] },
  { text: ["It waits for your yes."] },
];

/** Confirms what the first answer of the first conversation proposed. */
async function confirmFirst(app: FastifyInstance) {
  const payload = { conversationId: 1, turn: 1 };
  const response = await app.inject({
    method: "POST",
    url: "/api/chat/changes/confirm",
    payload,
  });
  expect(response.statusCode).toBe(200);
}

const read = async (app: FastifyInstance, url: string) =>
  (await app.inject({ method: "GET", url })).json();

describe("/api/conversations", () => {
  it("reads a conversation back after the server was started again", async () => {
    const path = join(mkdtempSync(join(tmpdir(), "enzo-conversations-")), "enzo.db");
    const start = () => {
      const db = openDatabase(path);
      runMigrations(db);
      const model = createScriptedModel([{ text: ["3 of 5."] }, { text: ["Two."] }]);
      return buildTestApp({ db, model });
    };
    const before = await start();
    await ask(before.app, "How close am I?");
    await ask(before.app, "What is left?", 1);
    await before.app.close();

    const { app } = await start();
    const own = { conversationId: 1, source: null };
    expect(await read(app, "/api/conversations/1")).toEqual({
      id: 1,
      startedAt: TEST_NOW.toISOString(),
      messages: [
        { ...own, id: 1, turn: 1, from: "john", text: "How close am I?", state: null },
        { ...own, id: 2, turn: 1, from: "enzo", text: "3 of 5.", state: "finished" },
        { ...own, id: 3, turn: 2, from: "john", text: "What is left?", state: null },
        { ...own, id: 4, turn: 2, from: "enzo", text: "Two.", state: "finished" },
      ],
    });
    await app.close();
  });

  it("lists every conversation, newest first, with its first question, its date and whether a change is confirmed", async () => {
    let now = TEST_NOW;
    const model = createScriptedModel([
      ...PROPOSES_A_TASK,
      ...Array.from({ length: 3 }, () => ({ text: ["Two."] })),
    ]);
    const { app } = await buildTestApp({ now: () => now, model });
    expect(await read(app, "/api/conversations")).toEqual([]);

    await ask(app, "How close am I?");
    await confirmFirst(app);
    await ask(app, "What is on my list?");
    now = new Date(2027, 2, 11, 9, 0);
    await ask(app, "What are my goals?");
    await ask(app, "What is left?", 1);

    const first = TEST_NOW.toISOString();
    const none = { hasConfirmedChange: false };
    expect(await read(app, "/api/conversations")).toEqual([
      { id: 3, startedAt: now.toISOString(), firstQuestion: "What are my goals?", ...none },
      { id: 2, startedAt: first, firstQuestion: "What is on my list?", ...none },
      { id: 1, startedAt: first, firstQuestion: "How close am I?", hasConfirmedChange: true },
    ]);
    await app.close();
  });

  it("deletes a conversation with its messages, changes and undo record, and keeps its token records", async () => {
    const model = createScriptedModel(PROPOSES_A_TASK);
    const { app, db } = await buildTestApp({ model });
    await ask(app, "How close am I?");
    await confirmFirst(app);
    await ask(app, "What is on my list?");
    expect(db.$client.prepare("select turn from chat_undo_records").pluck().all()).toEqual([1]);

    const response = await app.inject({ method: "DELETE", url: "/api/conversations/1" });

    expect(response.statusCode).toBe(204);
    expect(response.body).toBe("");
    expect(await read(app, "/api/conversations")).toEqual([expect.objectContaining({ id: 2 })]);
    const column = (sql: string) => db.$client.prepare(sql).pluck().all();
    expect(column("select conversation_id from conversation_messages")).toEqual([2, 2]);
    expect(column("select conversation_id from chat_changes")).toEqual([2]);
    expect(column("select conversation_id from chat_undo_records")).toEqual([]);
    expect(column("select id from token_uses")).toEqual([1, 2, 3, 4]);
    await app.close();
  });

  it.each([
    ["GET", "7", 404, "not_found"],
    ["DELETE", "7", 404, "not_found"],
    ["GET", "0", 400, "invalid_input"],
    ["DELETE", "first", 400, "invalid_input"],
  ] as const)("answers %s of %s with %i", async (method, id, status, code) => {
    const { app } = await buildTestApp();
    const response = await app.inject({ method, url: `/api/conversations/${id}` });

    expect(response.statusCode).toBe(status);
    expect(ApiErrorSchema.parse(response.json()).code).toBe(code);
    await app.close();
  });
});
