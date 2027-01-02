import {
  type ChatChange,
  type ChatEvent,
  type ConversationDetail,
  type ConversationMessage,
  type ConversationSummary,
  MAX_TURNS,
  type TaskWithHistory,
} from "@enzo/shared";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { settingQueries } from "../api/settings.ts";
import { chatStatuses, gemmaStatus } from "../test/chatStatus.ts";
import { createEventStream, type EventStream } from "../test/eventStream.ts";
import { type Answers, renderApp, type StubRequest } from "../test/renderApp.tsx";

const answers = {
  "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
  "/api/settings": [],
  "/api/backups": { lastBackupAt: null },
  "/api/conversations": [],
  "/api/chat/status": chatStatuses.missing,
};

afterEach(() => {
  vi.useRealTimers();
});

/** Opens Chat. Each question gets an open stream of its own, in the order they are asked. */
async function openChat(more: Answers = {}, path = "/chat", now?: () => Date) {
  const streams: EventStream[] = [];
  const app = renderApp({
    path,
    now,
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

  const { server, router } = app;
  /** Whether each question's request was given up, in the order they were asked. */
  const abandoned = () =>
    server.fetchStub.mock.calls
      .filter(([address]) => address === "/api/chat")
      .map(([, init]) => init?.signal?.aborted);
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
    givenUp: () => abandoned().at(-1),
    abandoned,
    /** The address of each conversation that the server was asked to delete. */
    deleted: () =>
      server.requests.filter(({ method }) => method === "DELETE").map(({ path }) => path),
    address: () => router.state.location.pathname,
  };
}

const conversation = () => screen.getByRole("region", { name: "Conversation" });
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ask Enzo" });
const ask = (question: string) => userEvent.type(box(), `${question}{Enter}`);
const press = (name: string) => userEvent.click(screen.getByRole("button", { name }));
const text = (written: string): ChatEvent => ({ type: "text", text: written });
const done = (written: string, source?: string, changes?: ChatChange[]): ChatEvent => ({
  type: "done",
  message: { from: "enzo", text: written, source, changes },
});

/** Goes to another screen through the navigation. */
async function goTo(name: string) {
  const [link] = screen.getAllByRole("link", { name });
  if (!link) {
    throw new Error(`no link to ${name}`);
  }
  await userEvent.click(link);
  await screen.findByRole("heading", { level: 1, name });
}

/** A row of the list, started this morning unless it says when. */
const row = (
  id: number,
  firstQuestion: string,
  startedAt = new Date(2027, 2, 10, 8, 0),
  hasConfirmedChange = false,
): ConversationSummary => ({
  id,
  firstQuestion,
  startedAt: startedAt.toISOString(),
  hasConfirmedChange,
});

/** An answer with how it ended, or none when Enzo never got to one. */
type SavedTurn = [
  question: string,
  answer?: Pick<ConversationMessage, "text" | "state" | "source" | "changes">,
];
const finished = (written: string) => ({ text: written, state: "finished", source: null }) as const;

/** A conversation as the API gives it alone. */
function saved(id: number, turns: SavedTurn[]): ConversationDetail {
  return {
    id,
    startedAt: new Date(2027, 2, 10, 8, 0).toISOString(),
    messages: turns.flatMap(([question, answer], index): ConversationMessage[] => {
      const own = { conversationId: id, turn: index + 1 };
      const asked = { from: "john", text: question, source: null, state: null } as const;
      return [
        { ...own, id: index * 2 + 1, ...asked },
        ...(answer ? [{ ...own, id: index * 2 + 2, from: "enzo" as const, ...answer }] : []),
      ];
    }),
  };
}

/** An answer of the server that comes only when the test gives it. */
function lateAnswer() {
  let give: (answer: unknown) => void = () => {};
  const promise = new Promise<unknown>((resolve) => {
    give = resolve;
  });
  return { answer: () => promise, give: (answer: unknown) => give(answer) };
}

/** Two saved conversations: 5, and 4 from the day before. */
const twoSaved: Answers = {
  "/api/conversations": [
    row(5, "How close am I?"),
    row(4, "What are my goals?", new Date(2027, 2, 9, 20, 0)),
  ],
  "/api/conversations/5": saved(5, [
    ["How close am I?", { ...finished("3 of 5 are finished."), source: "From: your goals" }],
  ]),
  "/api/conversations/4": saved(4, [["What are my goals?", finished("There are two.")]]),
};

const side = () => screen.getByRole("complementary", { name: "Past conversations" });
/** The list's rows, each as its question and its date. */
const rows = (list = side()) =>
  within(list)
    .queryAllByRole("listitem")
    .map((item) =>
      ["title", "detail"].map(
        (part) => item.querySelector(`[data-slot="list-row-${part}"]`)?.textContent,
      ),
    );

describe("the Chat screen", () => {
  it("has its title, the conversation, and the box", async () => {
    await openChat();

    expect(within(conversation()).getByRole("textbox", { name: "Ask Enzo" })).toBe(box());
    expect(screen.getByRole("button", { name: "New conversation" })).toBeTruthy();
  });

  it.each([
    {
      status: chatStatuses.present,
      note: "Enzo changes your data only after you confirm. Questions go to Claude Sonnet 5.6 at Anthropic.",
    },
    {
      status: chatStatuses.missing,
      note: "No key is set up, so answers are scripted. Enter an Anthropic key in Settings.",
    },
    {
      status: chatStatuses.unusable,
      note: "The key file can't be used, so answers are scripted. Enter an Anthropic key in Settings.",
    },
    {
      status: gemmaStatus,
      note: "Enzo changes your data only after you confirm. Gemma answers on this Mac, and nothing leaves it.",
    },
  ])("says where questions go: $status.name, key $status.keyState, and answers", async (row) => {
    const { stream } = await openChat({ "/api/chat/status": row.status });

    const noteId = box().getAttribute("aria-describedby") ?? "";
    expect(document.getElementById(noteId)?.textContent).toBe(row.note);

    await ask("What is left?");
    await stream().send(done("A made-up answer."));
    expect(screen.getByText("A made-up answer.")).toBeTruthy();
  });

  it("says where questions go once a key is saved on the other device", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { server } = await openChat();
    expect(screen.getByText(/^No key is set up/)).toBeTruthy();

    server.answers["/api/chat/status"] = chatStatuses.present;
    await act(() => vi.advanceTimersByTimeAsync(10_000));

    await screen.findByText(/Questions go to Claude Sonnet 5\.6 at Anthropic\.$/);
    expect(screen.queryByText(/^No key is set up/)).toBeNull();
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

  it("is sent alone, with the conversation's id once the server has given it", async () => {
    const { stream, sent } = await openChat();
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 7, turn: 1 });
    await stream().send(done("Two are left.", "From: your goals"));
    await ask("And by when?");
    await press("Stop the answer");
    await ask("Why?");

    expect(sent()).toEqual([
      { question: "What is left?" },
      { conversationId: 7, question: "And by when?" },
      { conversationId: 7, question: "Why?" },
    ]);
  });
});

describe("the conversation", () => {
  it("is cleared by New conversation, also during an answer, and stays in the list", async () => {
    const { stream, sent, givenUp, address, server } = await openChat();
    await ask("What is left?");
    expect(rows()).toEqual([]);
    server.answers["/api/conversations"] = [row(7, "What is left?")];
    server.answers["/api/conversations/7"] = saved(7, [["What is left?"]]);
    await stream().send({ type: "conversation", id: 7, turn: 1 });
    await stream().send(text("Two deliverables"));

    await waitFor(() => expect(rows()).toEqual([["What is left?", "Today"]]));
    expect(address()).toBe("/chat/7");
    expect(document.activeElement).toBe(box());
    await userEvent.type(box(), "And by");

    await press("New conversation");

    expect(givenUp()).toBe(true);
    expect(box().value).toBe("");
    await waitFor(() => expect(address()).toBe("/chat"));
    expect(await screen.findByText(/^Nothing asked yet\./)).toBeTruthy();
    expect(within(conversation()).queryByText("What is left?")).toBeNull();
    expect(screen.queryByText("Two deliverables")).toBeNull();
    expect(rows()).toEqual([["What is left?", "Today"]]);

    await ask("hello");
    expect(sent().at(-1)).toEqual({ question: "hello" });
  });

  it("is kept while John is on another screen, and goes on, until the page is reloaded", async () => {
    const { stream, unmount } = await openChat();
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

describe("a proposed change", () => {
  const CONFIRM = "POST /api/chat/changes/confirm";
  const CANCEL = "POST /api/chat/changes/cancel";
  const UNDO = "POST /api/chat/changes/undo";
  const question = "Add Book the physio for today";
  const answer = "I propose one new task.";
  const summary = 'Add the task "Book the physio" on Wed 10 Mar';
  const change = (state: ChatChange["state"], id = 1): ChatChange => ({ id, summary, state });
  /** The conversation as the server has it, with its one answer's change in this state. */
  const savedAs = (state: ChatChange["state"]) =>
    saved(7, [[question, { ...finished(answer), changes: [change(state)] }]]);

  /** Asks for a task, and gets an answer that proposes it. */
  async function propose(more: Answers = {}) {
    const app = await openChat(more);
    await ask(question);
    app.server.answers["/api/conversations/7"] = savedAs("waiting");
    await app.stream().send({ type: "conversation", id: 7, turn: 1 });
    await app.stream().send(done(answer, undefined, [change("waiting")]));
    await app.stream().end();
    await waitFor(() => expect(app.address()).toBe("/chat/7"));
    return app;
  }

  /** What shows of each proposal: its changes, its buttons with whether each works, and its outcome. */
  const proposals = () =>
    within(conversation())
      .queryAllByRole("list", { name: "Proposed changes" })
      .map((list) => {
        const proposal = within(list.parentElement ?? list);
        return {
          changes: within(list)
            .getAllByRole("listitem")
            .map((item) => item.textContent),
          buttons: proposal
            .queryAllByRole<HTMLButtonElement>("button")
            .map(({ textContent, disabled }) => [textContent, !disabled]),
          outcome: proposal.queryByText(/^(Confirmed|Cancelled|Undone)$/)?.textContent,
        };
      });
  const both = (work: boolean) => [
    ["Confirm", work],
    ["Cancel", work],
  ];
  const waiting = { changes: [summary], buttons: both(true), outcome: undefined };
  const decided = (outcome: string) => ({ changes: [summary], buttons: [], outcome });

  const stretch: ChatChange = {
    id: 2,
    summary: 'Delete the task "Stretch"',
    state: "waiting",
    deletes: true,
  };
  it.each([
    { what: "only a delete", changes: [stretch], destructive: true },
    { what: "a new task and a delete", changes: [change("waiting"), stretch], destructive: true },
    { what: "only a new task", changes: [change("waiting")], destructive: false },
  ])("has a destructive Confirm when it deletes something: $what", async (row) => {
    const turns: SavedTurn[] = [[question, { ...finished(answer), changes: row.changes }]];
    await openChat({ "/api/conversations/5": saved(5, turns) }, "/chat/5");

    expect(proposals()).toEqual([{ ...waiting, changes: row.changes.map((each) => each.summary) }]);
    const confirm = screen.getByRole("button", { name: "Confirm" });
    expect(confirm.classList.contains("text-destructive")).toBe(row.destructive);
  });

  it("is made once John confirms it, and Today then has the task", async () => {
    const physio: TaskWithHistory = {
      id: 9,
      title: "Book the physio",
      day: "2027-03-10",
      deliverableId: null,
      doneOn: null,
      position: 0,
      carryOverCount: 0,
      movedFrom: null,
    };
    let tasks: TaskWithHistory[] = [];
    const { server, stream } = await openChat({
      "/api/tasks": ({ search }: StubRequest) => (search === "?day=2027-03-10" ? tasks : []),
      "/api/deliverables": [],
      "/api/goals": [],
    });
    server.answers[CONFIRM] = () => {
      tasks = [physio];
      server.answers["/api/conversations/7"] = savedAs("confirmed");
      return [change("confirmed")];
    };
    const reads = () =>
      server.requests.filter(
        ({ path, search }) => path === "/api/tasks" && search === "?day=2027-03-10",
      ).length;
    await goTo("Today");
    expect(reads()).toBe(1);

    await goTo("Chat");
    await ask(question);
    server.answers["/api/conversations/7"] = savedAs("waiting");
    await stream().send({ type: "conversation", id: 7, turn: 1 });
    await stream().send(done(answer, undefined, [change("waiting")]));
    expect(proposals()).toEqual([waiting]);

    await press("Confirm");

    await waitFor(() => expect(proposals()).toEqual([decided("Confirmed")]));
    expect(server.requests.filter(({ path }) => path.startsWith("/api/chat/changes"))).toEqual([
      expect.objectContaining({
        path: "/api/chat/changes/confirm",
        body: { conversationId: 7, turn: 1 },
      }),
    ]);
    expect(screen.queryByRole("alert")).toBeNull();

    await goTo("Today");
    expect(await screen.findByRole("checkbox", { name: physio.title })).toBeTruthy();
    expect(reads()).toBe(2);
  });

  /** The conversation with its change confirmed, which has a record. */
  const savedAsUndoable = saved(7, [
    [question, { ...finished(answer), changes: [{ ...change("confirmed"), canUndo: true }] }],
  ]);
  const undoable = (works: boolean) => ({ ...decided("Confirmed"), buttons: [["Undo", works]] });

  it("can be undone once it is confirmed, and Today's tasks are then asked for again", async () => {
    const late = lateAnswer();
    const { server } = await openChat({
      "/api/tasks": [],
      "/api/deliverables": [],
      "/api/goals": [],
      "/api/conversations": [row(7, question, undefined, true)],
      "/api/conversations/7": savedAsUndoable,
      [UNDO]: late.answer,
    });
    const reads = () =>
      server.requests.filter(
        ({ path, search }) => path === "/api/tasks" && search === "?day=2027-03-10",
      ).length;
    await goTo("Today");
    expect(reads()).toBe(1);

    await goTo("Chat");
    await userEvent.click(await within(side()).findByRole("link", { name: question }));
    await waitFor(() => expect(proposals()).toEqual([undoable(true)]));

    await press("Undo");
    expect(proposals()).toEqual([undoable(false)]);

    server.answers["/api/conversations/7"] = savedAs("undone");
    late.give([change("undone")]);
    await waitFor(() => expect(proposals()).toEqual([decided("Undone")]));
    expect(server.requests.find(({ path }) => path === "/api/chat/changes/undo")?.body).toEqual({
      conversationId: 7,
      turn: 1,
    });

    await goTo("Today");
    await waitFor(() => expect(reads()).toBe(2));
  });

  it("can be undone right after it is confirmed in the live conversation", async () => {
    const { server } = await propose();
    server.answers[CONFIRM] = () => {
      server.answers["/api/conversations/7"] = savedAsUndoable;
      return [{ ...change("confirmed"), canUndo: true }];
    };
    await press("Confirm");
    await waitFor(() => expect(proposals()).toEqual([undoable(true)]));

    server.answers[UNDO] = () => {
      server.answers["/api/conversations/7"] = savedAs("undone");
      return [change("undone")];
    };
    await press("Undo");
    await waitFor(() => expect(proposals()).toEqual([decided("Undone")]));
  });

  it("says why when the server refuses to undo it, until it is undone elsewhere", async () => {
    const error = `Can't undo: the task "Book the physio" has changed since.`;
    const { server, queryClient } = await openChat(
      {
        "/api/conversations/7": savedAsUndoable,
        [UNDO]: Response.json({ error, code: "conflict" }, { status: 409 }),
      },
      "/chat/7",
    );

    await press("Undo");

    expect((await screen.findByRole("alert")).textContent).toBe(
      `Enzo's changes couldn't be undone. ${error}`,
    );
    await waitFor(() => expect(proposals()).toEqual([undoable(true)]));

    server.answers["/api/conversations/7"] = savedAs("undone");
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(proposals()).toEqual([decided("Undone")]));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is dropped once John cancels it", async () => {
    const { server } = await propose();
    server.answers[CANCEL] = () => {
      server.answers["/api/conversations/7"] = savedAs("cancelled");
      return [change("cancelled")];
    };

    await press("Cancel");

    await waitFor(() => expect(proposals()).toEqual([decided("Cancelled")]));
    expect(server.requests.find(({ path }) => path === "/api/chat/changes/cancel")?.body).toEqual({
      conversationId: 7,
      turn: 1,
    });
  });

  it.each([
    { name: "Confirm", address: CONFIRM, state: "confirmed", outcome: "Confirmed" },
    { name: "Cancel", address: CANCEL, state: "cancelled", outcome: "Cancelled" },
  ] as const)("can't be answered twice while $name is carried out", async (row) => {
    const late = lateAnswer();
    const { server } = await propose({ [row.address]: late.answer });

    await press(row.name);
    expect(proposals()).toEqual([{ ...waiting, buttons: both(false) }]);

    server.answers["/api/conversations/7"] = savedAs(row.state);
    late.give([change(row.state)]);
    await waitFor(() => expect(proposals()).toEqual([decided(row.outcome)]));
  });

  it.each([
    {
      name: "Confirm",
      address: CONFIRM,
      says: "Enzo's proposal couldn't be confirmed. That day is frozen.",
    },
    {
      name: "Cancel",
      address: CANCEL,
      says: "Enzo's proposal couldn't be cancelled. That day is frozen.",
    },
  ])("says why when the server refuses $name, and can be answered again", async (row) => {
    const refusal = { error: "That day is frozen.", code: "day_frozen" };
    const { server } = await propose({ [row.address]: Response.json(refusal, { status: 409 }) });

    await press(row.name);

    expect((await screen.findByRole("alert")).textContent).toBe(row.says);
    await waitFor(() => expect(proposals()).toEqual([waiting]));

    server.answers[CANCEL] = () => {
      server.answers["/api/conversations/7"] = savedAs("cancelled");
      return [change("cancelled")];
    };
    await press("Cancel");
    await waitFor(() => expect(proposals()).toEqual([decided("Cancelled")]));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("is cancelled by the next question, once the server has that", async () => {
    const { stream } = await propose();

    await ask("What is left?");
    expect(proposals()).toEqual([waiting]);
    await stream().send({ type: "conversation", id: 7, turn: 2 });

    expect(proposals()).toEqual([decided("Cancelled")]);
  });

  it("isn't cancelled by the next question when John confirmed it on the other device", async () => {
    const { server, stream } = await propose();
    const reads = () =>
      server.requests.filter(({ path }) => path === "/api/conversations/7").length;
    await waitFor(() => expect(reads()).toBe(1));

    server.answers["/api/conversations/7"] = savedAs("confirmed");
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 7, turn: 2 });

    await waitFor(() => expect(proposals()).toEqual([decided("Confirmed")]));
  });

  it.each([
    { name: "Confirm", address: CONFIRM },
    { name: "Cancel", address: CANCEL },
  ])("shows only what became of it when $name comes after the other device", async (row) => {
    const refusal = { error: "Nothing is waiting for your answer.", code: "conflict" };
    const { server, queryClient } = await propose({
      [row.address]: Response.json(refusal, { status: 409 }),
    });
    server.answers["/api/conversations/7"] = savedAs("confirmed");

    await press(row.name);

    await waitFor(() => expect(proposals()).toEqual([decided("Confirmed")]));
    await waitFor(() => expect(queryClient.isMutating()).toBe(0));
    // The cache tells the screen in a timer of its own, so that a failure would show by now.
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows what John answered on the other device", async () => {
    const { server, queryClient } = await propose();

    server.answers["/api/conversations/7"] = savedAs("confirmed");
    await act(() => queryClient.invalidateQueries());

    await waitFor(() => expect(proposals()).toEqual([decided("Confirmed")]));
  });

  it("shows in a saved conversation with what became of it, and can be confirmed there", async () => {
    const turns = (last: ChatChange["state"]): SavedTurn[] =>
      (["confirmed", "cancelled", last] as const).map((state, index) => [
        `Question ${index + 1}`,
        { ...finished(answer), changes: [change(state, index + 1)] },
      ]);
    const { server } = await openChat(
      { "/api/conversations/5": saved(5, turns("waiting")) },
      "/chat/5",
    );
    expect(proposals()).toEqual([decided("Confirmed"), decided("Cancelled"), waiting]);

    server.answers[CONFIRM] = () => {
      server.answers["/api/conversations/5"] = saved(5, turns("confirmed"));
      return [change("confirmed", 3)];
    };
    await press("Confirm");
    await waitFor(() => expect(proposals().at(-1)).toEqual(decided("Confirmed")));
    expect(server.requests.find(({ method }) => method === "POST")?.body).toEqual({
      conversationId: 5,
      turn: 3,
    });
  });
});

describe("the past conversations", () => {
  it("are rows with the first question and the date, with the open one marked", async () => {
    await openChat(twoSaved, "/chat/5");

    expect(rows()).toEqual([
      ["How close am I?", "Today"],
      ["What are my goals?", "Tue 9 Mar"],
    ]);
    const marked = within(side())
      .getAllByRole("link")
      .filter((link) => link.hasAttribute("aria-current"));
    expect(marked.map((link) => link.textContent)).toEqual(["How close am I?"]);
  });

  it("say that there are none yet", async () => {
    await openChat();

    expect(within(side()).getByText("No conversations yet.")).toBeTruthy();
  });

  it.each([
    { from: "the side list", findList: async () => side() },
    {
      from: "the dialog",
      findList: async () => {
        await press("Past conversations");
        return screen.findByRole("dialog", { name: "Past conversations" });
      },
    },
  ])("open from $from, and go on with the next question", async ({ findList }) => {
    const { address, sent, stream } = await openChat(twoSaved);
    await userEvent.type(box(), "What is left?");
    const list = await findList();
    expect(rows(list)).toHaveLength(2);

    await userEvent.click(within(list).getByRole("link", { name: "How close am I?" }));

    await waitFor(() => expect(address()).toBe("/chat/5"));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(await within(conversation()).findByText("How close am I?")).toBeTruthy();
    expect(within(conversation()).getByText("3 of 5 are finished.")).toBeTruthy();
    expect(within(conversation()).getByText("From: your goals")).toBeTruthy();

    // What was typed is still there.
    await userEvent.type(box(), "{Enter}");
    expect(sent()).toEqual([{ conversationId: 5, question: "What is left?" }]);
    await stream().send({ type: "conversation", id: 5, turn: 2 });
    await stream().send(done("Two are left."));
    expect(within(conversation()).getByText("3 of 5 are finished.")).toBeTruthy();
    expect(within(conversation()).getByText("Two are left.")).toBeTruthy();
  });

  it("show how each answer ended, and ask the last one again when it failed", async () => {
    const { sent, stream } = await openChat(
      {
        "/api/conversations/5": saved(5, [
          ["One?", { text: "", state: "failed", source: null }],
          ["Two?", { text: "Half of", state: "stopped", source: null }],
          ["Three?"],
          ["Four?", { text: "A start", state: "failed", source: null }],
        ]),
      },
      "/chat/5",
    );

    const shown = [...(conversation().firstElementChild?.children ?? [])].map(
      (part) => part.textContent,
    );
    expect(shown).toEqual([
      "One?",
      "The answer wasn't finished.",
      "Two?",
      "Half of",
      "Three?",
      "Four?",
      "A start",
      "The answer wasn't finished.",
      "Ask again",
    ]);

    await press("Ask again");
    expect(sent()).toEqual([{ conversationId: 5, question: "Four?" }]);
    await stream().send({ type: "conversation", id: 5, turn: 5 });
    await stream().send(done("All of it."));
    expect(screen.queryByText("A start")).toBeNull();
    expect(screen.getByText("All of it.")).toBeTruthy();
  });

  it("can be read while an answer goes on in another, which a question here ends", async () => {
    const { stream, abandoned, address } = await openChat(twoSaved);
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 7, turn: 1 });
    await waitFor(() => expect(address()).toBe("/chat/7"));
    const open = async (name: string, answer: string) => {
      await userEvent.click(within(side()).getByRole("link", { name }));
      await within(conversation()).findByText(answer);
    };

    await open("How close am I?", "3 of 5 are finished.");
    expect(abandoned()).toEqual([false]);
    expect(screen.queryByText("What is left?")).toBeNull();
    expect(screen.getByRole("button", { name: "Send question" })).toBeTruthy();

    await ask("And by when?");
    expect(abandoned()).toEqual([true, false]);
    await stream().send(text("By 1 June"));
    expect(within(conversation()).getByText("By 1 June")).toBeTruthy();
    expect(within(conversation()).getByText("3 of 5 are finished.")).toBeTruthy();
  });

  it("show what was asked on the other device since", async () => {
    const { stream, queryClient, server, address } = await openChat();
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 7, turn: 1 });
    server.answers["/api/conversations/7"] = saved(7, [["What is left?", finished("Two.")]]);
    await stream().send(done("Two."));
    await waitFor(() => expect(address()).toBe("/chat/7"));

    server.answers["/api/conversations/7"] = saved(7, [
      ["What is left?", finished("Two.")],
      ["And by when?", finished("By 1 June.")],
    ]);
    await queryClient.invalidateQueries();

    expect(await within(conversation()).findByText("By 1 June.")).toBeTruthy();
    expect(within(conversation()).getAllByText("Two.")).toHaveLength(1);
  });

  it("show what was asked on the other device before the next question here", async () => {
    const { stream, server } = await openChat(twoSaved, "/chat/5");
    await ask("Why?");
    server.answers["/api/conversations/5"] = saved(5, [
      ["How close am I?", finished("3 of 5 are finished.")],
      ["And by when?", finished("By 1 June.")],
      ["Why?"],
    ]);
    await stream().send({ type: "conversation", id: 5, turn: 3 });
    await stream().send(done("You planned it so."));

    await within(conversation()).findByText("By 1 June.");
    const shown = [...(conversation().firstElementChild?.children ?? [])].map(
      (part) => part.textContent,
    );
    expect(shown).toEqual([
      "How close am I?",
      "3 of 5 are finished.",
      "And by when?",
      "By 1 June.",
      "Why?",
      "You planned it so.",
    ]);
  });

  it("open also when a new conversation is saved while they load", async () => {
    const { stream, server, address } = await openChat(twoSaved);
    const loaded = lateAnswer();
    server.answers["/api/conversations/5"] = loaded.answer;
    await ask("What is left?");
    await userEvent.click(within(side()).getByRole("link", { name: "How close am I?" }));
    await stream().send({ type: "conversation", id: 7, turn: 1 });
    loaded.give(twoSaved["/api/conversations/5"]);

    expect(await within(conversation()).findByText("3 of 5 are finished.")).toBeTruthy();
    expect(address()).toBe("/chat/5");
  });
});

describe("deleting a conversation", () => {
  /** Presses the bin of a row, and gives the question that it opens. */
  async function pressBin(question: string) {
    await userEvent.click(within(side()).getByRole("button", { name: `Delete ${question}` }));
    return screen.findByRole("alertdialog", { name: "Delete this conversation?" });
  }
  const confirm = (dialog: HTMLElement) =>
    userEvent.click(within(dialog).getByRole("button", { name: "Delete conversation" }));

  it("asks first, and then takes the open one away for an empty one", async () => {
    const { deleted, address, server } = await openChat(twoSaved, "/chat/5");
    await userEvent.type(box(), "And by");

    const dialog = await pressBin("How close am I?");
    expect(
      within(dialog).getByText(
        '"How close am I?" will be deleted, with every question and answer in it.',
      ),
    ).toBeTruthy();
    expect(deleted()).toEqual([]);

    server.answers["DELETE /api/conversations/5"] = () => {
      server.answers["/api/conversations"] = [row(4, "What are my goals?")];
      return 204;
    };
    await confirm(dialog);

    await waitFor(() => expect(address()).toBe("/chat"));
    expect(deleted()).toEqual(["/api/conversations/5"]);
    expect(await screen.findByText(/^Nothing asked yet\./)).toBeTruthy();
    expect(box().value).toBe("");
    await waitFor(() => expect(rows()).toEqual([["What are my goals?", "Today"]]));
  });

  it.each([
    { has: "a confirmed change", hasConfirmedChange: true },
    { has: "none", hasConfirmedChange: false },
  ])("says what can't be undone any more when it has $has", async ({ hasConfirmedChange }) => {
    await openChat({
      "/api/conversations": [row(5, "How close am I?", undefined, hasConfirmedChange)],
    });

    const dialog = await pressBin("How close am I?");

    const says = within(dialog).queryByText("Its changes can no longer be undone.");
    expect(says !== null).toBe(hasConfirmedChange);
  });

  it("leads to an empty one also when John asked in another before, which goes on", async () => {
    const { address, sent, abandoned } = await openChat(
      { ...twoSaved, "DELETE /api/conversations/4": 204 },
      "/chat/5",
    );
    await ask("What is left?");
    await userEvent.click(within(side()).getByRole("link", { name: "What are my goals?" }));
    await within(conversation()).findByText("There are two.");
    await confirm(await pressBin("What are my goals?"));

    await waitFor(() => expect(address()).toBe("/chat"));
    expect(await screen.findByText(/^Nothing asked yet\./)).toBeTruthy();
    expect(abandoned()).toEqual([false]);

    await ask("hello");
    expect(sent().at(-1)).toEqual({ question: "hello" });
  });

  it("leaves the open one behind when another is deleted before the server has answered", async () => {
    const gone = lateAnswer();
    const { address } = await openChat(
      {
        ...twoSaved,
        "DELETE /api/conversations/5": gone.answer,
        "DELETE /api/conversations/4": 204,
      },
      "/chat/5",
    );
    await confirm(await pressBin("How close am I?"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    await confirm(await pressBin("What are my goals?"));
    gone.give(204);

    await waitFor(() => expect(address()).toBe("/chat"));
  });

  it("doesn't call John back from the conversation that is loading by then", async () => {
    const gone = lateAnswer();
    const loaded = lateAnswer();
    const { address, server } = await openChat(
      { ...twoSaved, "DELETE /api/conversations/5": gone.answer },
      "/chat/5",
    );
    await userEvent.type(box(), "And by");
    await confirm(await pressBin("How close am I?"));
    await waitFor(() => expect(screen.queryByRole("alertdialog")).toBeNull());
    server.answers["/api/conversations/4"] = loaded.answer;
    await userEvent.click(within(side()).getByRole("link", { name: "What are my goals?" }));
    gone.give(204);
    // The list is read again once the delete is answered.
    const listReads = () =>
      server.requests.filter(({ path }) => path === "/api/conversations").length;
    await waitFor(() => expect(listReads()).toBe(2));
    loaded.give(twoSaved["/api/conversations/4"]);

    expect(await within(conversation()).findByText("There are two.")).toBeTruthy();
    expect(address()).toBe("/chat/4");
    expect(box().value).toBe("And by");
  });

  it("leaves the open one when it is another, and works from the dialog", async () => {
    const { deleted, address, server } = await openChat(twoSaved, "/chat/5");
    server.answers["DELETE /api/conversations/4"] = () => {
      server.answers["/api/conversations"] = [row(5, "How close am I?")];
      return 204;
    };
    await press("Past conversations");
    const list = await screen.findByRole("dialog", { name: "Past conversations" });
    await userEvent.click(within(list).getByRole("button", { name: "Delete What are my goals?" }));
    await confirm(await screen.findByRole("alertdialog", { name: "Delete this conversation?" }));

    await waitFor(() => expect(rows()).toEqual([["How close am I?", "Today"]]));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(deleted()).toEqual(["/api/conversations/4"]);
    expect(address()).toBe("/chat/5");
    expect(within(conversation()).getByText("3 of 5 are finished.")).toBeTruthy();
  });

  it("says why under the header when the server refuses it", async () => {
    const error = "Something went wrong on the server.";
    const { address } = await openChat(
      {
        ...twoSaved,
        "DELETE /api/conversations/5": Response.json({ error, code: "internal" }, { status: 500 }),
      },
      "/chat/5",
    );
    await confirm(await pressBin("How close am I?"));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe(error);
    expect(conversation().contains(alert)).toBe(false);
    expect(address()).toBe("/chat/5");
    expect(rows()).toHaveLength(2);
  });

  it("says once the server is back that it may have been deleted", async () => {
    await openChat(
      { ...twoSaved, "DELETE /api/conversations/5": new TypeError("Failed to fetch") },
      "/chat/5",
    );
    await confirm(await pressBin("How close am I?"));
    await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
    await press("Try again");

    expect((await screen.findByRole("alert")).textContent).toBe(
      "The server didn't answer, so the conversation may already be deleted. Check the list before you delete it again.",
    );
  });
});

describe("a full conversation", () => {
  const full = "This conversation has reached its limit of 40 questions. Start a new one to go on.";
  const asked = (count: number) =>
    Array.from(
      { length: count },
      (_, index): SavedTurn => [`Question ${index + 1}`, finished(`Answer ${index + 1}`)],
    );

  it("says so in place of the box, and offers a new one", async () => {
    const { address } = await openChat(
      { "/api/conversations/5": saved(5, asked(MAX_TURNS)) },
      "/chat/5",
    );

    expect(within(conversation()).getByText(full)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Ask Enzo" })).toBeNull();

    await userEvent.click(within(conversation()).getByRole("button", { name: "New conversation" }));
    await waitFor(() => expect(address()).toBe("/chat"));
    expect(await screen.findByText(/^Nothing asked yet\./)).toBeTruthy();
    expect(box()).toBeTruthy();
    expect(screen.queryByText(full)).toBeNull();
  });

  it("is full once the 40th answer has ended, and what was typed goes to the new one", async () => {
    const { stream } = await openChat(
      { "/api/conversations/5": saved(5, asked(MAX_TURNS - 1)) },
      "/chat/5",
    );
    await ask("Question 40");
    await stream().send({ type: "conversation", id: 5, turn: 40 });
    await stream().send(text("Answer"));
    expect(screen.queryByText(full)).toBeNull();
    expect(screen.getByRole("button", { name: "Stop the answer" })).toBeTruthy();
    await userEvent.type(box(), "And by when?");

    await stream().send(done("Answer 40"));
    expect(screen.getByText(full)).toBeTruthy();
    expect(screen.queryByRole("textbox", { name: "Ask Enzo" })).toBeNull();

    await userEvent.click(within(conversation()).getByRole("button", { name: "New conversation" }));
    expect(await screen.findByText(/^Nothing asked yet\./)).toBeTruthy();
    expect(box().value).toBe("And by when?");
  });
});

describe("with the AI off", () => {
  const SETTINGS = "/api/settings";
  const off = [{ name: "use-ai", value: "off" }];
  const note = "The AI is off, so nothing can be asked.";
  const sentence = "The AI is off. Turn it on in Settings.";
  const noBox = () => screen.queryByRole("textbox", { name: "Ask Enzo" }) === null;
  const askAgain = () => screen.queryByRole("button", { name: "Ask again" });

  it("says so in place of the box, with a link to Settings, until it is on again", async () => {
    const { server, queryClient } = await openChat({ [SETTINGS]: off });

    expect(screen.getByText(/^Nothing asked yet\./).textContent).toBe("Nothing asked yet.");
    expect(within(conversation()).getByText(note)).toBeTruthy();
    const link = within(conversation()).getByRole("link", { name: "Open settings" });
    expect(link.getAttribute("href")).toBe("/settings");
    expect(noBox()).toBe(true);

    server.answers[SETTINGS] = [{ name: "use-ai", value: "on" }];
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(box()).toBeTruthy());
    expect(screen.queryByText(note)).toBeNull();
    expect(screen.getByText(/^Nothing asked yet\. You can ask/)).toBeTruthy();
  });

  it.each<{ which: string; turns: SavedTurn[]; reads: string }>([
    {
      which: "whose last answer failed",
      turns: [["What is left?", { text: "Two of", state: "failed", source: null }]],
      reads: "Two of",
    },
    {
      which: "that is full",
      turns: Array.from(
        { length: MAX_TURNS },
        (_, index): SavedTurn => [`Question ${index + 1}`, finished(`Answer ${index + 1}`)],
      ),
      reads: "Answer 40",
    },
  ])("still shows a conversation $which, with nothing to ask", async ({ turns, reads }) => {
    await openChat({ [SETTINGS]: off, "/api/conversations/5": saved(5, turns) }, "/chat/5");

    expect(await within(conversation()).findByText(reads)).toBeTruthy();
    expect(within(conversation()).getByText(note)).toBeTruthy();
    expect(noBox()).toBe(true);
    expect(askAgain()).toBeNull();
    expect(screen.queryByText(/has reached its limit/)).toBeNull();
    expect(within(conversation()).queryByRole("button", { name: "New conversation" })).toBeNull();
  });

  it("keeps the box while an answer is in progress, so that Stop works", async () => {
    const { server, queryClient, givenUp, stream } = await openChat();
    await ask("What is left?");
    await stream().send(text("Two of"));

    server.answers[SETTINGS] = off;
    await act(() => queryClient.invalidateQueries());
    expect(queryClient.getQueryData(settingQueries.list().queryKey)).toEqual(off);
    expect(box()).toBeTruthy();
    expect(screen.queryByText(note)).toBeNull();

    await press("Stop the answer");
    expect(givenUp()).toBe(true);
    expect(screen.getByText(note)).toBeTruthy();
    expect(noBox()).toBe(true);
    expect(screen.getByText("Two of")).toBeTruthy();
  });

  it.each<{ how: string; answer?: Response }>([
    {
      how: "refuses the question",
      answer: Response.json({ error: sentence, code: "ai_off" }, { status: 409 }),
    },
    { how: "ends the answer" },
  ])("is found out when the server $how, and is past once it is on", async ({ answer }) => {
    const { server, stream, queryClient } = await openChat(
      answer ? { "POST /api/chat": answer } : {},
    );
    const reads = () => server.requests.filter(({ path }) => path === SETTINGS).length;
    // As when John has turned it off on his other device.
    server.answers[SETTINGS] = off;

    await ask("What is left?");
    if (!answer) {
      await stream().send({ type: "error", kind: "ai_off", message: sentence });
      await stream().end();
    }

    expect(await screen.findByText(note)).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(sentence);
    expect(screen.getByText("What is left?")).toBeTruthy();
    expect(noBox()).toBe(true);
    expect(askAgain()).toBeNull();
    await waitFor(() => expect(reads()).toBe(2));

    server.answers[SETTINGS] = [{ name: "use-ai", value: "on" }];
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(box()).toBeTruthy());
    expect(screen.getByRole("alert").textContent).toBe(
      "The AI was off, so there is no finished answer.",
    );
    expect(askAgain()).toBeTruthy();
  });
});

describe("at the monthly limit", () => {
  const SETTINGS = "/api/settings";
  const COST = "/api/chat/cost";
  const limitOf = (value: string) => [{ name: "ai-monthly-limit", value }];
  const costOf = (dollars: number) => ({ dollars, unpricedModels: [] });
  const sentence =
    "The chat has reached its limit of $5.00 for this month. It has cost $5.02. Change the limit in Settings.";
  const past = "The chat had reached its monthly limit, so there is no finished answer.";

  /** Fails once, and then gives the answer. */
  const failsFirst = (answer: unknown) => {
    let asked = 0;
    return () => {
      asked += 1;
      return asked === 1 ? 500 : answer;
    };
  };

  type Row = { how: string; next: Answers; nextMonth?: boolean; atRefusal?: Answers };
  it.each<Row>([
    { how: "the limit is raised above the cost", next: { [SETTINGS]: limitOf("10") } },
    { how: "the limit is raised, and is still reached", next: { [SETTINGS]: limitOf("5.01") } },
    { how: "the limit is taken away", next: { [SETTINGS]: limitOf("off") } },
    { how: "a new month begins", next: { [COST]: costOf(0) }, nextMonth: true },
    {
      how: "the limit is raised, also when the cost couldn't be read at first",
      next: { [SETTINGS]: limitOf("10") },
      atRefusal: { [COST]: failsFirst(costOf(5.02)) },
    },
    {
      how: "the limit is raised, also when the limit couldn't be read at first",
      next: { [SETTINGS]: limitOf("10") },
      atRefusal: { [SETTINGS]: failsFirst(limitOf("5")) },
    },
  ])("says so with the server's sentence, which is past once $how", async (row) => {
    const { next, nextMonth, atRefusal } = row;
    let now = new Date(2027, 2, 31, 23, 59);
    const refusal = { error: sentence, code: "over_monthly_limit" };
    const { server, queryClient } = await openChat(
      { "POST /api/chat": Response.json(refusal, { status: 409 }) },
      "/chat",
      () => now,
    );
    const reads = (address: string) =>
      server.requests.filter(({ path }) => path === address).length;
    // As when John has set the limit on his other device. Here there is none yet.
    server.answers[SETTINGS] = limitOf("5");
    server.answers[COST] = costOf(5.02);
    Object.assign(server.answers, atRefusal);

    await ask("What is left?");
    expect((await screen.findByRole("alert")).textContent).toBe(sentence);
    await act(async () => {
      await queryClient.invalidateQueries();
      // The cache tells the screen in a timer of its own, so that it has shown what was read.
      await new Promise((resolve) => setTimeout(resolve, 10));
    });
    expect(reads(COST)).toBeGreaterThan(1);
    expect(screen.getByRole("alert").textContent).toBe(sentence);

    Object.assign(server.answers, next);
    if (nextMonth) {
      now = new Date(2027, 3, 1, 0, 1);
      act(() => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
    } else {
      await act(() => queryClient.invalidateQueries());
    }
    await waitFor(() => expect(screen.getByRole("alert").textContent).toBe(past));
    expect(screen.getByText("What is left?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask again" })).toBeTruthy();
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

  it("gives way to the whole answer once the server has saved it after all", async () => {
    const { stream, server } = await openChat(twoSaved, "/chat/5");
    const first: SavedTurn = ["How close am I?", finished("3 of 5 are finished.")];
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 5, turn: 2 });
    await stream().send(text("Two"));
    // The server hasn't seen that the connection is lost, and is still writing.
    server.answers["/api/conversations/5"] = saved(5, [first, ["What is left?"]]);
    await stream().breakOff();
    expect(screen.getByRole("alert").textContent).toBe(cutOff);
    expect(screen.getByText("Two")).toBeTruthy();

    server.answers["/api/conversations/5"] = saved(5, [
      first,
      ["What is left?", finished("Two deliverables are left.")],
    ]);
    const whole = await screen.findByText("Two deliverables are left.", {}, { timeout: 4000 });
    expect(conversation().contains(whole)).toBe(true);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask again" })).toBeNull();
  });

  it("gives way to the whole answer also when John has asked something else since", async () => {
    const { stream, server } = await openChat(twoSaved, "/chat/5");
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 5, turn: 2 });
    await stream().breakOff();
    await ask("Why?");
    await stream().send({ type: "conversation", id: 5, turn: 3 });
    await stream().send(done("You planned it so."));
    expect(screen.getByRole("alert").textContent).toBe(cutOff);

    server.answers["/api/conversations/5"] = saved(5, [
      ["How close am I?", finished("3 of 5 are finished.")],
      ["What is left?", finished("Two deliverables are left.")],
      ["Why?", finished("You planned it so.")],
    ]);
    expect(
      await screen.findByText("Two deliverables are left.", {}, { timeout: 4000 }),
    ).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("gives way to the whole answer also when the server never finished an earlier one", async () => {
    const { stream, server } = await openChat(twoSaved, "/chat/5");
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 5, turn: 2 });
    await stream().send(text("Two"));
    await stream().breakOff();
    await ask("Why?");
    await stream().send({ type: "conversation", id: 5, turn: 3 });
    await stream().breakOff();
    expect(screen.getAllByRole("alert")).toHaveLength(2);

    server.answers["/api/conversations/5"] = saved(5, [
      ["How close am I?", finished("3 of 5 are finished.")],
      ["What is left?", { text: "Two", state: "stopped", source: null }],
      ["Why?", finished("You planned it so.")],
    ]);
    expect(await screen.findByText("You planned it so.", {}, { timeout: 4000 })).toBeTruthy();
    // The other one is still cut off.
    expect(screen.getByRole("alert").textContent).toBe(cutOff);
    expect(screen.queryByRole("button", { name: "Ask again" })).toBeNull();
  });

  it.each<{ how: string; end: (stream: EventStream) => Promise<void>; later: SavedTurn[] }>([
    { how: "never gets to the server", end: (stream) => stream.breakOff(), later: [] },
    {
      how: "is saved and fails as well",
      end: async (stream) => {
        await stream.send({ type: "conversation", id: 5, turn: 3 });
        await stream.send({ type: "error", kind: "unreachable", message: noModel });
      },
      later: [["What is left?", { text: "", state: "failed", source: null }]],
    },
    { how: "hangs until John stops it", end: () => press("Stop the answer"), later: [] },
  ])("gives way to the whole answer also when asking again $how", async ({ end, later }) => {
    const { stream, sent, server } = await openChat(twoSaved, "/chat/5");
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 5, turn: 2 });
    await stream().breakOff();
    await press("Ask again");
    expect(sent()).toHaveLength(2);
    await end(stream());

    server.answers["/api/conversations/5"] = saved(5, [
      ["How close am I?", finished("3 of 5 are finished.")],
      ["What is left?", finished("Two deliverables are left.")],
      ...later,
    ]);
    expect(
      await screen.findByText("Two deliverables are left.", {}, { timeout: 4000 }),
    ).toBeTruthy();
    expect(within(conversation()).getAllByText("What is left?")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Ask again" })).toBeNull();
  });

  it("gives way to the whole answer once only, with a turn of the other device between its tries", async () => {
    const { stream, server } = await openChat(twoSaved, "/chat/5");
    await ask("What is left?");
    await stream().send({ type: "conversation", id: 5, turn: 2 });
    await stream().breakOff();
    await press("Ask again");

    server.answers["/api/conversations/5"] = saved(5, [
      ["How close am I?", finished("3 of 5 are finished.")],
      ["What is left?", finished("Two deliverables are left.")],
      ["And by when?", finished("By March.")],
      ["What is left?"],
    ]);
    await stream().send({ type: "conversation", id: 5, turn: 4 });
    expect(await screen.findByText("By March.")).toBeTruthy();
    await stream().breakOff();

    expect(
      await screen.findByText("Two deliverables are left.", {}, { timeout: 4000 }),
    ).toBeTruthy();
    expect(within(conversation()).getAllByText("What is left?")).toHaveLength(1);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("doesn't keep back an answer that was still being written when John asked the next one", async () => {
    const first: SavedTurn = ["How close am I?", finished("3 of 5 are finished.")];
    const { stream, server } = await openChat(
      { ...twoSaved, "/api/conversations/5": saved(5, [first, ["What is left?"]]) },
      "/chat/5",
    );
    await ask("Why?");
    await stream().send({ type: "conversation", id: 5, turn: 3 });
    await stream().send(done("You planned it so."));

    server.answers["/api/conversations/5"] = saved(5, [
      first,
      ["What is left?", finished("Two deliverables are left.")],
      ["Why?", finished("You planned it so.")],
    ]);
    expect(
      await screen.findByText("Two deliverables are left.", {}, { timeout: 4000 }),
    ).toBeTruthy();
  });

  it("stays when the server never saved the question, whatever it has of the earlier ones", async () => {
    const error = "Something went wrong on the server.";
    const { queryClient } = await openChat(
      {
        ...twoSaved,
        "POST /api/chat": Response.json({ error, code: "internal" }, { status: 500 }),
      },
      "/chat/5",
    );
    await ask("What is left?");
    await screen.findByRole("alert");

    await queryClient.invalidateQueries();
    expect(screen.getByRole("alert").textContent).toBe(error);
    expect(within(conversation()).getByText("What is left?")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ask again" })).toBeTruthy();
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
