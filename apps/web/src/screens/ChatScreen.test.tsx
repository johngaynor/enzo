import type { ChatEvent } from "@enzo/shared";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { createEventStream, type EventStream } from "../test/eventStream.ts";
import { type Answers, renderApp } from "../test/renderApp.tsx";

const answers = {
  "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
  "/api/settings": [],
  "/api/backups": { lastBackupAt: null },
};

/** Opens Chat. Each question gets an open stream of its own, in the order they are asked. */
async function openChat(more: Answers = {}) {
  const streams: EventStream[] = [];
  const app = renderApp({
    path: "/chat",
    answers: {
      ...answers,
      "POST /api/chat": () => {
        const stream = createEventStream();
        streams.push(stream);
        return stream.response;
      },
      ...more,
    },
  });
  await screen.findByRole("heading", { level: 1, name: "Chat" });

  const { server } = app;
  return {
    ...app,
    /** The answer to the last question. */
    stream: () => {
      const last = streams.at(-1);
      if (!last) {
        throw new Error("Nothing was asked");
      }
      return last;
    },
    /** What was sent with each question. */
    sent: () => server.requests.filter(({ path }) => path === "/api/chat").map(({ body }) => body),
    /** Whether the last question's request was given up. */
    givenUp: () => server.fetchStub.mock.calls.at(-1)?.[1]?.signal?.aborted,
  };
}

const conversation = () => screen.getByRole("region", { name: "Conversation" });
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ask Enzo" });
const ask = (question: string) => userEvent.type(box(), `${question}{Enter}`);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const text = (written: string): ChatEvent => ({ type: "text", text: written });
const done = (written: string, source?: string): ChatEvent => ({
  type: "done",
  message: { from: "enzo", text: written, source },
});

describe("the Chat screen", () => {
  it("has its title, the conversation, and the box with its note", async () => {
    await openChat();

    expect(within(conversation()).getByRole("textbox", { name: "Ask Enzo" })).toBe(box());
    expect(screen.getByText("Enzo can read your data and can't change it.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "New conversation" })).toBeTruthy();
  });

  it("gives three example questions as plain text until something is asked", async () => {
    await openChat();

    const examples = screen.getByText(/^Nothing asked yet\./);
    expect(examples.textContent).toBe(
      'Nothing asked yet. You can ask "What are my active goals?", "How close am I to a goal?" or "What is on the list for today?"',
    );
    expect(examples.closest("a, button")).toBeNull();
    expect(examples.querySelector("a, button")).toBeNull();

    await ask("hello");
    expect(screen.queryByText(/^Nothing asked yet\./)).toBeNull();
  });
});

describe("an answer", () => {
  it("shows the question at once, then the status, then the answer as it is written", async () => {
    const { stream } = await openChat();

    await ask("What is left?");
    expect(screen.getByText("What is left?")).toBeTruthy();
    expect(box().value).toBe("");
    expect(screen.getByRole("status").textContent).toBe("Working on an answer");

    await stream().send({ type: "status", text: "Reading Run a half marathon" });
    expect(screen.getByRole("status").textContent).toBe("Reading Run a half marathon");

    await stream().send(text("Two deliverables "));
    expect(screen.getByText("Two deliverables")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();

    await stream().send(text("are left."));
    expect(screen.getByText("Two deliverables are left.")).toBeTruthy();

    // A status can also come after some text, and then shows under it.
    await stream().send({ type: "status", text: "Reading the tasks" });
    expect(screen.getByText("Two deliverables are left.")).toBeTruthy();
    expect(screen.getByRole("status").textContent).toBe("Reading the tasks");

    await stream().send(done("Two deliverables are left.", "From: your goals"));
    expect(screen.getByText("Two deliverables are left.")).toBeTruthy();
    expect(screen.getByText("From: your goals")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getByRole("button", { name: "Send question" })).toBeTruthy();

    // The server then closes the stream, which is no failure.
    await stream().end();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByText("Two deliverables are left.")).toBeTruthy();
    expect(screen.getByText("From: your goals")).toBeTruthy();
  });

  it("has a paragraph for each line, and a list for lines that begin with a dash", async () => {
    const { stream } = await openChat();
    await ask("What is left?");

    await stream().send(
      done("Two are left:\n- A 10-mile run\n\n- The race\n\nNo task is planned."),
    );

    const list = within(conversation()).getByRole("list");
    expect(
      within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["A 10-mile run", "The race"]);
    expect(list.previousElementSibling?.textContent).toBe("Two are left:");
    expect(list.nextElementSibling?.textContent).toBe("No task is planned.");
  });

  it("is stopped by Stop, which keeps what was written, and is the only one until then", async () => {
    const { stream, sent, givenUp } = await openChat();
    await ask("What is left?");
    await stream().send(text("Two deliverables"));

    await ask("And by when?");
    expect(sent()).toHaveLength(1);
    expect(box().value).toBe("And by when?");
    expect(givenUp()).toBe(false);

    await press("Stop the answer");
    expect(givenUp()).toBe(true);
    expect(screen.getByRole("button", { name: "Send question" })).toBeTruthy();

    await stream().send(text(" are left."));
    expect(screen.getByText("Two deliverables")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is asked for with the earlier turns that have an answer", async () => {
    const { stream, sent } = await openChat();
    await ask("What is left?");
    await stream().send(done("Two are left.", "From: your goals"));
    await ask("And by when?");
    await stream().send(text("By 1 "));
    await press("Stop the answer");
    await ask("Why?");
    await press("Stop the answer");
    await ask("How many?");

    const first = [
      { from: "john", text: "What is left?" },
      { from: "enzo", text: "Two are left." },
    ];
    const second = [
      { from: "john", text: "And by when?" },
      { from: "enzo", text: "By 1 " },
    ];
    expect(sent()).toEqual([
      { conversation: [], question: "What is left?" },
      { conversation: first, question: "And by when?" },
      { conversation: [...first, ...second], question: "Why?" },
      // The one before was stopped with nothing written.
      { conversation: [...first, ...second], question: "How many?" },
    ]);
  });
});

describe("the conversation", () => {
  it("is cleared by New conversation, also during an answer", async () => {
    const { stream, sent, givenUp } = await openChat();
    await ask("What is left?");
    await stream().send(text("Two deliverables"));
    await userEvent.type(box(), "And by");

    await press("New conversation");

    expect(givenUp()).toBe(true);
    expect(screen.queryByText("What is left?")).toBeNull();
    expect(screen.queryByText("Two deliverables")).toBeNull();
    expect(screen.getByText(/^Nothing asked yet\./)).toBeTruthy();
    expect(box().value).toBe("");

    await ask("hello");
    expect(sent().at(-1)).toEqual({ conversation: [], question: "hello" });
    // What was given up says nothing about the new question.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Working on an answer");
  });

  it("is kept while John is on another screen, and goes on, until the page is reloaded", async () => {
    const { stream, unmount } = await openChat();
    const goTo = async (name: string) => {
      const [link] = screen.getAllByRole("link", { name });
      if (!link) {
        throw new Error(`no link to ${name}`);
      }
      await userEvent.click(link);
      await screen.findByRole("heading", { level: 1, name });
    };
    await ask("What is left?");
    await stream().send(text("Two deliverables"));

    await goTo("Settings");
    expect(screen.queryByText("What is left?")).toBeNull();
    await stream().send(text(" are left."));
    await goTo("Chat");

    expect(screen.getByText("What is left?")).toBeTruthy();
    expect(screen.getByText("Two deliverables are left.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Stop the answer" })).toBeTruthy();

    unmount();
    await openChat();
    expect(screen.getByText(/^Nothing asked yet\./)).toBeTruthy();
  });
});

describe("a question that fails", () => {
  const cutOff = "The answer was cut off.";
  const noModel = "Can't reach the model. The rest of Enzo works as before.";
  const declined = "The model declined to answer that.";

  /** Fails the answer as the server does: with an event, after which it closes the stream. */
  const failWith = (event: ChatEvent) => async (stream: EventStream) => {
    await stream.send(event);
    await stream.end();
  };

  it.each<{ how: string; fail: (stream: EventStream) => Promise<void>; says: string }>([
    {
      how: "the model can't be reached",
      fail: failWith({ type: "error", kind: "unreachable", message: noModel }),
      says: noModel,
    },
    {
      how: "the model declines",
      fail: failWith({ type: "error", kind: "refused", message: declined }),
      says: declined,
    },
    {
      how: "the answer is cut off",
      fail: failWith({ type: "error", kind: "cut_off", message: cutOff }),
      says: cutOff,
    },
    { how: "the connection is lost", fail: (stream) => stream.breakOff(), says: cutOff },
    { how: "the stream just ends", fail: (stream) => stream.end(), says: cutOff },
  ])("keeps what was written and can be asked again when $how", async ({ fail, says }) => {
    const { stream, sent } = await openChat();
    await ask("How many?");
    await stream().send(done("Five."));
    await ask("What is left?");
    await stream().send(text("Two deliverables"));

    await fail(stream());

    expect(screen.getByRole("alert").textContent).toBe(says);
    expect(screen.getByText("Two deliverables")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Send question" })).toBeTruthy();

    await press("Ask again");
    expect(sent()).toHaveLength(3);
    expect(sent()[2]).toEqual(sent()[1]);
    expect(screen.getAllByText("What is left?")).toHaveLength(1);
    expect(screen.queryByText("Two deliverables")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();

    await stream().send(done("Two are left."));
    expect(screen.getByText("Two are left.")).toBeTruthy();
  });

  it("offers to ask again on the last one only", async () => {
    const { stream } = await openChat();
    await ask("What is left?");
    await stream().breakOff();
    await ask("And by when?");

    expect(screen.getByRole("alert").textContent).toBe(cutOff);
    expect(screen.queryByRole("button", { name: "Ask again" })).toBeNull();
  });

  it("says the server's own sentence when the server refuses it", async () => {
    const error = "Something went wrong on the server.";
    const { sent } = await openChat({
      "POST /api/chat": Response.json({ error, code: "internal" }, { status: 500 }),
    });
    await ask("What is left?");

    expect((await screen.findByRole("alert")).textContent).toBe(error);
    await press("Ask again");
    await waitFor(() => expect(sent()).toHaveLength(2));
    expect(sent()[1]).toEqual(sent()[0]);
  });

  it("says that the server didn't answer, once the server is back", async () => {
    await openChat({ "POST /api/chat": new TypeError("Failed to fetch") });
    await ask("What is left?");

    await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
    expect(screen.queryByRole("heading", { name: "Chat" })).toBeNull();
    await press("Try again");

    await screen.findByRole("heading", { level: 1, name: "Chat" });
    expect(screen.getByRole("alert").textContent).toBe("The server didn't answer.");
    expect(screen.getByText("What is left?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask again" })).toBeTruthy();
  });
});
