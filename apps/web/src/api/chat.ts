import { type ChatEvent, ChatEventSchema, type ChatQuestion } from "@enzo/shared";
import { getRouteApi } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import type { Connection } from "./connection.ts";
import { HttpError, sendForStream, UnreachableError } from "./http.ts";

const root = getRouteApi("__root__");

/** What shows from the moment a question is sent until the server says more. */
const WORKING = "Working on an answer";
const CUT_OFF = "The answer was cut off.";

/** One question, and what came of it. */
export type ChatTurn = {
  id: number;
  /** As John typed it. */
  question: string;
  /** What was written so far. Empty until there is something to read. */
  answer: string;
  /** What the answer was made from. */
  source?: string;
  /** What Enzo is doing right now. */
  status?: string;
  state: "answering" | "finished" | "stopped" | "failed";
  /** Why there is no finished answer, as a sentence for John. */
  failure?: string;
};

/**
 * The conversation on the Chat screen. It lives outside the screen, so that it
 * is still there, and an answer goes on, while John is somewhere else. It is
 * gone from the screen once the page is reloaded. The server keeps it, and has
 * its earlier turns, so a question is sent with only the conversation's id.
 */
export type Chat = {
  /** Oldest first. A new array each time that anything changes. */
  turns: () => readonly ChatTurn[];
  subscribe: (listener: () => void) => () => void;
  /** Asks a question. Does nothing while an answer is in progress. */
  send: (question: string) => void;
  /** Ends the answer in progress and keeps what was written. */
  stop: () => void;
  /** Asks the last question again, in place of the try that failed. */
  askAgain: () => void;
  /** Forgets the conversation, and ends the answer in progress. */
  clear: () => void;
};

export function createChat({ connection }: { connection: Connection }): Chat {
  let turns: readonly ChatTurn[] = [];
  /** The request of the answer in progress. What comes of any other is ignored. */
  let current: AbortController | undefined;
  let lastId = 0;
  /** The server's number for this conversation. Unknown until it answers the first question. */
  let conversationId: number | undefined;
  const listeners = new Set<() => void>();

  const show = (next: readonly ChatTurn[]) => {
    turns = next;
    for (const listener of listeners) {
      listener();
    }
  };

  /** Changes the last turn, which is the only one that ever changes. */
  const change = (changes: Partial<ChatTurn>) => {
    show(turns.map((turn, index) => (index === turns.length - 1 ? { ...turn, ...changes } : turn)));
  };

  /** Ends the answer in progress, as the turn then shows it. */
  const end = (changes: Partial<ChatTurn> & Pick<ChatTurn, "state">) => {
    current = undefined;
    change({ status: undefined, ...changes });
  };

  const take = (event: ChatEvent) => {
    switch (event.type) {
      case "conversation":
        conversationId = event.id;
        break;
      case "text":
        change({ answer: (turns.at(-1)?.answer ?? "") + event.text, status: undefined });
        break;
      case "status":
        change({ status: event.text });
        break;
      case "done":
        end({ state: "finished", answer: event.message.text, source: event.message.source });
        break;
      case "error":
        end({ state: "failed", failure: event.message });
        break;
    }
  };

  const ask = async (earlier: readonly ChatTurn[], question: string) => {
    const request = new AbortController();
    current = request;
    lastId += 1;
    show([...earlier, { id: lastId, question, answer: "", status: WORKING, state: "answering" }]);

    try {
      const body: ChatQuestion = { conversationId, question };
      const stream = await sendForStream("/api/chat", { body, signal: request.signal });
      for await (const event of readEvents(stream)) {
        if (current !== request) {
          return;
        }
        take(event);
      }
      if (current === request) {
        end({ state: "failed", failure: CUT_OFF });
      }
    } catch (error) {
      if (current !== request) {
        return;
      }
      end({ state: "failed", failure: whyNoAnswer(error) });
      if (error instanceof UnreachableError) {
        connection.set(false);
      }
    }
  };

  return {
    turns: () => turns,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send: (question) => {
      if (!current) {
        void ask(turns, question);
      }
    },
    stop: () => {
      if (current) {
        current.abort();
        end({ state: "stopped" });
      }
    },
    askAgain: () => {
      const last = turns.at(-1);
      if (last?.state === "failed") {
        void ask(turns.slice(0, -1), last.question);
      }
    },
    clear: () => {
      current?.abort();
      current = undefined;
      conversationId = undefined;
      show([]);
    },
  };
}

/** The conversation, kept up to date, and what can be done with it. */
export function useChat() {
  const chat = root.useRouteContext({ select: (context) => context.chat });
  const turns = useSyncExternalStore(chat.subscribe, chat.turns);
  return { chat, turns };
}

function whyNoAnswer(error: unknown): string {
  if (error instanceof UnreachableError) {
    return "The server didn't answer.";
  }
  // Anything else went wrong in the middle of the stream.
  return error instanceof HttpError ? error.message : CUT_OFF;
}

/**
 * Reads a stream of server-sent events as the server writes them: one `data:`
 * line of JSON, then a blank line. It fails on one that isn't a ChatEvent.
 */
export async function* readEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<ChatEvent> {
  // Not every Safari can loop over a stream, so this reads it by hand.
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let unread = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        return;
      }
      unread += decoder.decode(value, { stream: true });
      const blocks = unread.split("\n\n");
      // What follows the last blank line is an event that hasn't all arrived.
      unread = blocks.pop() ?? "";
      for (const block of blocks) {
        yield ChatEventSchema.parse(JSON.parse(block.replace(/^data: /, "")));
      }
    }
  } finally {
    // Nobody reads the rest. A stream that has failed already refuses this, which is fine.
    reader.cancel().catch(() => {});
  }
}
