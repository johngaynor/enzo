import type { ChatEvent } from "@enzo/shared";
import { describe, expect, it, vi } from "vitest";
import { asServerSentEvent, createEventStream, type EventStream } from "../test/eventStream.ts";
import { stubServer } from "../test/renderApp.tsx";
import { type Chat, createChat, readEvents } from "./chat.ts";
import { chatCostQueries } from "./chatCost.ts";
import { createConnection } from "./connection.ts";
import { createQueryClient } from "./queryClient.ts";

const text: ChatEvent = { type: "text", text: "Señor Gómez’s goal · 3 of 5 ✓" };
const done: ChatEvent = { type: "done", message: { from: "enzo", text: "3 of 5" } };
const encode = (written: string) => new TextEncoder().encode(written);

/** A body that arrives in these chunks. */
function bodyOf(chunks: Uint8Array[]): ReadableStream<Uint8Array> {
  return new ReadableStream({
    start: (controller) => {
      for (const chunk of chunks) {
        controller.enqueue(chunk);
      }
      controller.close();
    },
  });
}

async function read(chunks: Uint8Array[]): Promise<ChatEvent[]> {
  const events: ChatEvent[] = [];
  for await (const event of readEvents(bodyOf(chunks))) {
    events.push(event);
  }
  return events;
}

describe("createChat", () => {
  it.each(["stop", "clear"] as const)(
    "keeps a question asked right after %s apart from the answer that was given up",
    async (giveUp) => {
      const first = createEventStream();
      const second = createEventStream();
      const streams = [first, second];
      stubServer({ "POST /api/chat": () => streams.shift()?.response });
      const connection = createConnection();
      const queryClient = createQueryClient({ connection, retries: 0 });
      const chat = createChat({ connection, queryClient });
      const last = () => chat.live().turns.at(-1);

      chat.send("What is left?", chat.live());
      await first.send({ type: "text", text: "Two" });
      await vi.waitFor(() => expect(last()?.answer).toBe("Two"));

      // The first stream fails only after this, when the second question is the last one.
      chat[giveUp]();
      chat.send("And by when?", chat.live());
      await second.send({ type: "text", text: "By 1 June" });

      await vi.waitFor(() => expect(last()?.answer).toBe("By 1 June"));
      expect(last()).toMatchObject({ question: "And by when?", state: "answering" });
    },
  );

  it.each<[how: string, endIt: (stream: EventStream, chat: Chat) => unknown]>([
    ["finished", (stream) => stream.send(done)],
    ["failed", (stream) => stream.send({ type: "error", kind: "failed", message: "It failed." })],
    ["was stopped", (_stream, chat) => chat.stop()],
  ])("marks the cost as out of date once an answer %s, and not before", async (_how, endIt) => {
    const stream = createEventStream();
    stubServer({
      "POST /api/chat": () => stream.response,
      "/api/chat/cost": { dollars: 1.24, unpricedModels: [] },
    });
    const connection = createConnection();
    const queryClient = createQueryClient({ connection, retries: 0 });
    const chat = createChat({ connection, queryClient });
    const cost = chatCostQueries.thisMonth();
    await queryClient.query(cost);
    const isOutOfDate = () => queryClient.getQueryState(cost.queryKey)?.isInvalidated;

    chat.send("What is left?", chat.live());
    await stream.send({ type: "conversation", id: 1, turn: 1 });
    await stream.send(text);
    await vi.waitFor(() => expect(chat.live().turns.at(-1)?.answer).not.toBe(""));
    expect(isOutOfDate()).toBe(false);

    await endIt(stream, chat);
    await vi.waitFor(() => expect(isOutOfDate()).toBe(true));
  });
});

describe("readEvents", () => {
  const both = encode(asServerSentEvent(text) + asServerSentEvent(done));

  it.each([
    ["in one chunk", [both]],
    // Every event, and every character of several bytes, is split.
    ["a byte at a time", [...both].map((byte) => Uint8Array.of(byte))],
  ])("gives each event once, when they arrive %s", async (_how, chunks) => {
    expect(await read(chunks)).toEqual([text, done]);
  });

  it("leaves out an event that the stream ends in the middle of", async () => {
    expect(await read([both.slice(0, -5)])).toEqual([text]);
  });

  it.each([
    ["isn't JSON", "data: {oops\n\n"],
    ["doesn't fit the schema", asServerSentEvent({ type: "thought", text: "Hm." })],
  ])("fails on an event that %s", async (_what, written) => {
    await expect(read([encode(written)])).rejects.toThrow();
  });
});
