import {
  API_ERROR_CODES,
  type ChatChange,
  type ChatEvent,
  ChatEventSchema,
  type ChatQuestion,
} from "@enzo/shared";
import type { QueryClient } from "@tanstack/react-query";
import { getRouteApi } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";
import { chatCostQueries } from "./chatCost.ts";
import type { Connection } from "./connection.ts";
import { conversationQueries, savedConversation } from "./conversations.ts";
import { HttpError, sendForStream, UnreachableError } from "./http.ts";
import { monthlyLimit, noteAiOff, settingQueries } from "./settings.ts";

const root = getRouteApi("__root__");

/** What shows from the moment a question is sent until the server says more. */
const WORKING = "Working on an answer";
const CUT_OFF = "The answer was cut off.";

/** One question, and what came of it. */
export type ChatTurn = {
  id: string;
  /**
   * The numbers that the server gave its tries, each once it had saved the question. Asking again
   * adds one, and keeps the earlier ones, since the server may still finish one of those.
   */
  numbers: readonly number[];
  /** As John typed it. */
  question: string;
  /** What was written so far. Empty until there is something to read. */
  answer: string;
  /** What the answer was made from. */
  source?: string;
  /** What the answer proposed. Missing when it proposed nothing. */
  changes?: readonly ChatChange[];
  /** What Enzo is doing right now. */
  status?: string;
  state: "answering" | "finished" | "stopped" | "failed";
  /** Why there is no finished answer, as a sentence for John. */
  failure?: string;
  /** Whether it failed since the AI was off. `failure` is then true only while it still is. */
  aiWasOff?: boolean;
  /**
   * The limit and the month's cost when it was refused for having reached the limit. `failure`
   * names both, so it is true only while both are the same.
   */
  overLimit?: LimitAndCost;
};

/** The monthly limit as its setting holds it, and what the month has cost. Each only if it could be read. */
export type LimitAndCost = { limit: string | undefined; dollars: number | undefined };

/** A conversation as the screen shows it, whether it was just asked in or only saved. */
export type ChatConversation = {
  /** Stays the same when a new one gets its `id`. Every new one has the same. */
  key: string;
  /** The server's number for it. Unknown until the server answers the first question. */
  id?: number;
  /** Oldest first. */
  turns: readonly ChatTurn[];
  /** The number of its last turn on the server. A question asked again counts twice there. */
  lastTurn: number;
  /** Whether it was begun here and hasn't been open at its own address yet. */
  isNew?: boolean;
};

/** What shows before anything is asked. */
export const EMPTY: ChatConversation = { key: "new", turns: [], lastTurn: 0 };

/**
 * The live conversation: the last one that John asked in since the page was
 * loaded. It lives outside the screen, so that it is still there, and an answer
 * goes on, while John is somewhere else. The server keeps every conversation, and
 * has the earlier turns, so a question is sent with only the conversation's id.
 */
export type Chat = {
  /** The live conversation, or an empty one. A new object each time that anything changes. */
  live: () => ChatConversation;
  /** The id of the conversation that was open last, which the navigation leads to. */
  lastOpen: () => number | undefined;
  subscribe: (listener: () => void) => () => void;
  /**
   * Asks a question in the conversation that is on the screen, which makes it the live one.
   * Does nothing while an answer is in progress there. One in progress elsewhere is ended.
   */
  send: (question: string, conversation: ChatConversation) => void;
  /** Ends the answer in progress and keeps what was written. */
  stop: () => void;
  /** Asks the last question again, in place of the try that failed. */
  askAgain: (conversation: ChatConversation) => void;
  /** Starts afresh, and ends the answer in progress. */
  clear: () => void;
  /** Notes which conversation is open. */
  remember: (conversationId: number | undefined) => void;
  /** Lets go of a conversation that is gone from the server. */
  forget: (conversationId: number) => void;
};

export type ChatOptions = { connection: Connection; queryClient: QueryClient };

export function createChat({ connection, queryClient }: ChatOptions): Chat {
  let live = EMPTY;
  let lastOpen: number | undefined;
  /** The request of the answer in progress. What comes of any other is ignored. */
  let current: AbortController | undefined;
  let lastId = 0;
  const listeners = new Set<() => void>();

  const tell = () => {
    for (const listener of listeners) {
      listener();
    }
  };

  const show = (next: ChatConversation) => {
    live = next;
    tell();
  };

  const remember = (conversationId: number | undefined) => {
    if (live.isNew && conversationId !== undefined && conversationId === live.id) {
      show({ ...live, isNew: false });
    }
    if (conversationId !== lastOpen) {
      lastOpen = conversationId;
      tell();
    }
  };

  /** Changes the last turn. Of the earlier ones, only their proposed changes ever change. */
  const change = (changes: Partial<ChatTurn>) => {
    const { turns } = live;
    show({
      ...live,
      turns: turns.map((turn, index) =>
        index === turns.length - 1 ? { ...turn, ...changes } : turn,
      ),
    });
  };

  /**
   * Marks what was read of the conversations as out of date. Only the list is read again at
   * once: the server may not have saved the end of an answer yet, and the live turns show it.
   */
  const refresh = () => {
    void queryClient.invalidateQueries({
      queryKey: conversationQueries.all(),
      refetchType: "none",
    });
    void queryClient.invalidateQueries({ queryKey: conversationQueries.list().queryKey });
  };

  /** Ends the answer in progress, as the turn then shows it. */
  const end = (changes: Partial<ChatTurn> & Pick<ChatTurn, "state">) => {
    current = undefined;
    change({ status: undefined, ...changes });
    refresh();
    void queryClient.invalidateQueries({ queryKey: chatCostQueries.all() });
  };

  /** Ends the answer in progress as one that failed, and says why. */
  const fail = (failure: string, why: Pick<ChatTurn, "aiWasOff" | "overLimit"> = {}) => {
    if (why.aiWasOff) {
      // First, so that the turn never shows as failed while the AI still seems to be on.
      noteAiOff(queryClient);
    }
    end({ state: "failed", failure, ...why });
  };

  /**
   * Reads the limit and the month's cost again, which the server has just refused a question for.
   * John may have set the limit on his other device.
   */
  const readOverLimit = async (): Promise<LimitAndCost> => {
    const [settings, cost] = await Promise.all([
      queryClient.query({ ...settingQueries.list(), staleTime: 0 }).catch(() => undefined),
      queryClient.query({ ...chatCostQueries.thisMonth(), staleTime: 0 }).catch(() => undefined),
    ]);
    return { limit: settings && monthlyLimit(settings), dollars: cost?.dollars };
  };

  /** Ends the answer in progress, if there is one, and takes nothing more of it. */
  const giveUp = () => {
    if (current) {
      current.abort();
      end({ state: "stopped" });
    }
  };

  const clear = () => {
    giveUp();
    show(EMPTY);
  };

  /** Puts the turns that were asked on the other device meanwhile before the one just asked. */
  const catchUp = async (conversationId: number, turn: number) => {
    const asked = live.turns.at(-1)?.id;
    const detail = await queryClient
      .query(conversationQueries.detail(conversationId))
      .catch(() => undefined);
    const last = live.turns.at(-1);
    if (detail && last && last.id === asked) {
      // The turn just asked stands for its earlier tries too.
      const messages = detail.messages.filter(
        (message) => message.turn < turn && !last.numbers.includes(message.turn),
      );
      show({ ...live, turns: [...savedConversation({ ...detail, messages }).turns, last] });
    }
  };

  const take = (event: ChatEvent) => {
    switch (event.type) {
      case "conversation": {
        const missedSome = event.turn > live.lastTurn + 1;
        // The server cancels what still waited when it saves the next question.
        const hadWaiting = live.turns.some(({ changes }) =>
          changes?.some(({ state }) => state === "waiting"),
        );
        const turns = live.turns.map(withoutWaiting);
        show({ ...live, turns, id: event.id, lastTurn: event.turn });
        change({ numbers: [...(live.turns.at(-1)?.numbers ?? []), event.turn] });
        refresh();
        if (hadWaiting) {
          // John may have confirmed it on the other device, which only the server's copy says.
          // This comes before catching up, which then waits for the same read.
          const { queryKey } = conversationQueries.detail(event.id);
          void queryClient.invalidateQueries({ queryKey });
        }
        if (missedSome) {
          void catchUp(event.id, event.turn);
        }
        break;
      }
      case "text":
        change({ answer: (live.turns.at(-1)?.answer ?? "") + event.text, status: undefined });
        break;
      case "status":
        change({ status: event.text });
        break;
      case "done":
        end({
          state: "finished",
          answer: event.message.text,
          source: event.message.source,
          changes: event.message.changes,
        });
        break;
      case "error":
        fail(event.message, { aiWasOff: event.kind === "ai_off" });
        break;
    }
  };

  /** Asks a question. `numbers` are those of its earlier tries. */
  const ask = async (
    conversation: ChatConversation,
    question: string,
    numbers: readonly number[] = [],
  ) => {
    giveUp();
    const request = new AbortController();
    current = request;
    lastId += 1;
    const turn: ChatTurn = {
      id: `asked ${lastId}`,
      numbers,
      question,
      answer: "",
      status: WORKING,
      state: "answering",
    };
    show({
      ...conversation,
      turns: [...conversation.turns, turn],
      isNew: conversation.id === undefined,
    });

    try {
      const body: ChatQuestion = { conversationId: conversation.id, question };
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
      const code = error instanceof HttpError ? error.code : undefined;
      // First, so that the turn never shows as failed beside an old limit or an old cost.
      const overLimit =
        code === API_ERROR_CODES.overMonthlyLimit ? await readOverLimit() : undefined;
      if (current !== request) {
        return;
      }
      fail(whyNoAnswer(error), { aiWasOff: code === API_ERROR_CODES.aiOff, overLimit });
      if (error instanceof UnreachableError) {
        connection.set(false);
      }
    }
  };

  return {
    live: () => live,
    lastOpen: () => lastOpen,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    send: (question, conversation) => {
      // Two new ones have the same key, and only one of them can be without an id.
      if (!current || conversation.key !== live.key || conversation.id !== live.id) {
        void ask(conversation, question);
      }
    },
    stop: giveUp,
    askAgain: (conversation) => {
      const last = conversation.turns.at(-1);
      if (last?.state === "failed") {
        const turns = conversation.turns.slice(0, -1);
        void ask({ ...conversation, turns }, last.question, last.numbers);
      }
    },
    clear: () => {
      clear();
      remember(undefined);
    },
    remember,
    forget: (conversationId) => {
      if (live.id === conversationId) {
        clear();
      }
      if (lastOpen === conversationId) {
        remember(undefined);
      }
    },
  };
}

/** The live conversation, kept up to date, and what can be done with it. */
export function useChat() {
  const chat = root.useRouteContext({ select: (context) => context.chat });
  const live = useSyncExternalStore(chat.subscribe, chat.live);
  return { chat, live };
}

/** The id of the conversation that was open last, kept up to date. */
export function useLastOpenConversation(): number | undefined {
  const chat = root.useRouteContext({ select: (context) => context.chat });
  return useSyncExternalStore(chat.subscribe, chat.lastOpen);
}

/** A turn in which each change that waited is cancelled. */
function withoutWaiting(turn: ChatTurn): ChatTurn {
  const changes = turn.changes?.map(
    (change): ChatChange =>
      change.state === "waiting" ? { ...change, state: "cancelled" } : change,
  );
  return changes ? { ...turn, changes } : turn;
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
