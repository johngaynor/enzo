import { MAX_RECORDING_BYTES } from "@enzo/shared";
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { chatStatuses } from "../test/chatStatus.ts";
import { createEventStream, type EventStream } from "../test/eventStream.ts";
import { type MicrophoneOptions, stubMicrophone } from "../test/microphone.ts";
import { type Answers, renderApp } from "../test/renderApp.tsx";

const HEARD = "What is left this week?";
const NOTE =
  "Enzo changes your data only after you confirm. Questions go to Claude Sonnet 5.6 at Anthropic.";
const REFUSED = "Enzo can't use the microphone. Allow it in the browser's settings.";
const NOTHING = "Enzo heard nothing. Try again.";
const FAILED = "The recording couldn't be transcribed. Try again.";

const canTranscribe = { ...chatStatuses.present, canTranscribe: true };

const answers = {
  "/api/health": { ok: true, today: "2027-03-10", todayIsOpen: true },
  "/api/settings": [],
  "/api/backups": { lastBackupAt: null },
  "/api/conversations": [],
  "/api/chat/status": canTranscribe,
  "POST /api/transcriptions": { text: HEARD },
};

afterEach(() => {
  vi.useRealTimers();
});

const button = (name: string) => screen.getByRole("button", { name });
const press = (name: string) => userEvent.click(button(name));
const mic = () =>
  screen.queryByRole("button", { name: /^(Dictate a question|Stop recording|Transcribing)$/ });
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ask Enzo" });
const isIdle = () => screen.findByRole("button", { name: "Dictate a question" });

/** Opens Chat in a page with a made-up microphone. */
async function openChat(more: Answers = {}, microphoneOptions: MicrophoneOptions = {}) {
  const microphone = stubMicrophone(microphoneOptions);
  let time = new Date(2027, 2, 10, 9, 0).getTime();
  const streams: EventStream[] = [];
  const app = renderApp({
    path: "/chat",
    now: () => new Date(time),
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

  const startRecording = async () => {
    await press("Dictate a question");
    await screen.findByRole("button", { name: "Stop recording" });
  };
  /** Lets this much time pass on the app's clock. */
  const pass = (ms: number) => {
    time += ms;
  };
  return {
    ...app,
    microphone,
    streams,
    pass,
    startRecording,
    /** Makes a whole recording of this length. */
    record: async (ms = 2_000) => {
      await startRecording();
      pass(ms);
      await press("Stop recording");
    },
    /** The body and the type of each recording that was sent. */
    recordings: () =>
      app.server.fetchStub.mock.calls
        .filter(([address]) => address === "/api/transcriptions")
        .map(([, init]) => ({
          bytes: init?.body as Uint8Array<ArrayBuffer>,
          type: new Headers(init?.headers).get("content-type"),
          givenUp: init?.signal?.aborted,
        })),
    /** What was sent with each question. */
    questions: () =>
      app.server.requests.filter(({ path }) => path === "/api/chat").map(({ body }) => body),
  };
}

/** An answer that waits until the test gives it. */
function lateAnswer() {
  let resolve: (answer: unknown) => void = () => {};
  const promise = new Promise<unknown>((give) => {
    resolve = give;
  });
  return { answer: () => promise, give: (answer?: unknown) => act(async () => resolve(answer)) };
}

async function leave() {
  const [link] = screen.getAllByRole("link", { name: "Settings" });
  if (!link) {
    throw new Error("No link to Settings");
  }
  await userEvent.click(link);
  await screen.findByRole("heading", { level: 1, name: "Settings" });
}

describe("the mic button", () => {
  it("shows when the server can transcribe and the page may ask for the microphone", async () => {
    await openChat();
    expect(mic()?.getAttribute("aria-label")).toBe("Dictate a question");
    expect(screen.getByText(NOTE)).toBeTruthy();
  });

  it.each<{ when: string; status?: unknown; change?: () => void }>([
    { when: "the server can't transcribe", status: chatStatuses.present },
    {
      when: "the page isn't a secure one",
      change: () => vi.stubGlobal("isSecureContext", false),
    },
    {
      when: "the browser has no microphone to ask for",
      change: () => Reflect.deleteProperty(navigator, "mediaDevices"),
    },
  ])("is absent when $when", async ({ status = canTranscribe, change }) => {
    stubMicrophone();
    change?.();
    renderApp({ path: "/chat", answers: { ...answers, "/api/chat/status": status } });
    await screen.findByText(NOTE);
    expect(mic()).toBeNull();
  });
});

describe("a recording", () => {
  it.each([
    { into: "an empty box", typed: "", reads: HEARD },
    { into: "a box with text", typed: "Kitchen.", reads: `Kitchen. ${HEARD}` },
    { into: "a box whose text ends in a space", typed: "Kitchen. ", reads: `Kitchen. ${HEARD}` },
  ])("puts its text into $into, and asks nothing", async ({ typed, reads }) => {
    const { microphone, record, recordings, questions } = await openChat();
    if (typed) {
      await userEvent.type(box(), typed);
    }
    await record();

    await waitFor(() => expect(box().value).toBe(reads));
    expect(document.activeElement).toBe(box());
    expect(await isIdle()).toBeTruthy();
    expect(microphone.isOpen()).toBe(false);
    expect(questions()).toEqual([]);

    const [sent, ...others] = recordings();
    expect(others).toEqual([]);
    expect(sent?.type).toBe("audio/wav");
    const bytes = sent?.bytes ?? new Uint8Array();
    expect(String.fromCharCode(...bytes.subarray(0, 4))).toBe("RIFF");
    // One second, as the mean of a channel of 0.5 and one of 0.
    expect(bytes.byteLength).toBe(44 + 32_000);
    expect(new DataView(bytes.buffer).getInt16(44, true)).toBe(8_192);
  });

  it.each<{ when: string; answer?: unknown; options?: MicrophoneOptions; says: string }>([
    {
      when: "the microphone is refused",
      options: { ask: () => Promise.reject(new DOMException("Made up", "NotAllowedError")) },
      says: REFUSED,
    },
    { when: "nothing was heard", answer: { text: "" }, says: NOTHING },
    {
      when: "the server fails",
      answer: Response.json({ error: "Made up", code: "transcription_failed" }, { status: 500 }),
      says: FAILED,
    },
    { when: "no answer comes", answer: new TypeError("Failed to fetch"), says: FAILED },
    { when: "the recorder can't be started", options: { cannotStart: true }, says: FAILED },
    { when: "it can't be decoded", options: { cannotDecode: true }, says: FAILED },
  ])("says so when $when, until the next press", async ({ answer, options, says }) => {
    const { microphone, pass } = await openChat(
      { "POST /api/transcriptions": answer ?? { text: HEARD } },
      options,
    );
    await press("Dictate a question");
    if (!options?.ask && !options?.cannotStart) {
      await screen.findByRole("button", { name: "Stop recording" });
      pass(2_000);
      await press("Stop recording");
    }
    if (answer instanceof Error) {
      await screen.findByRole("heading", { level: 1, name: "Can't reach the Mac Studio" });
      await press("Try again");
    }

    expect(await screen.findByText(says)).toBeTruthy();
    expect(screen.queryByText(NOTE)).toBeNull();
    expect(box().value).toBe("");
    expect(microphone.isOpen()).toBe(false);

    // The next one waits for John's answer, and the note is back already.
    stubMicrophone({ ask: () => new Promise(() => {}) });
    fireEvent.click(await isIdle());
    expect(await screen.findByText(NOTE)).toBeTruthy();
    expect(screen.queryByText(says)).toBeNull();
  });

  it("takes its message along when the button goes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const { record, server } = await openChat({ "POST /api/transcriptions": { text: "" } });
    await record();
    await screen.findByText(NOTHING);

    server.answers["/api/chat/status"] = chatStatuses.present;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    await waitFor(() => expect(mic()).toBeNull());
    expect(screen.getByText(NOTE)).toBeTruthy();

    server.answers["/api/chat/status"] = canTranscribe;
    await act(() => vi.advanceTimersByTimeAsync(5_000));
    expect(await isIdle()).toBeTruthy();
    expect(screen.queryByText(NOTHING)).toBeNull();
  });

  it.each([
    { ms: 499, sent: 0, reads: "" },
    { ms: 500, sent: 1, reads: HEARD },
  ])("of $ms ms is sent $sent times", async ({ ms, sent, reads }) => {
    const { microphone, record, recordings } = await openChat();
    await record(ms);
    await isIdle();
    await waitFor(() => expect(box().value).toBe(reads));
    expect(recordings()).toHaveLength(sent);
    expect(screen.getByText(NOTE)).toBeTruthy();
    expect(microphone.isOpen()).toBe(false);
  });

  it("ends by itself after 2 minutes, and fits what the server takes", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    // The timer of a page that isn't in view can be late.
    const { microphone, startRecording, pass, recordings } = await openChat({}, { seconds: 140 });
    await startRecording();
    pass(119_000);
    await act(() => vi.advanceTimersByTimeAsync(119_000));
    expect(button("Stop recording")).toBeTruthy();
    expect(recordings()).toEqual([]);

    pass(1_000);
    await act(() => vi.advanceTimersByTimeAsync(1_000));
    await waitFor(() => expect(box().value).toBe(HEARD));
    expect(microphone.isOpen()).toBe(false);
    const size = recordings()[0]?.bytes.byteLength;
    expect(size).toBe(44 + 120 * 32_000);
    expect(size).toBeLessThanOrEqual(MAX_RECORDING_BYTES);
  });

  it("is sent when the browser ends it", async () => {
    const { microphone, startRecording, pass } = await openChat();
    await startRecording();
    pass(2_000);
    act(() => microphone.unplug());
    await waitFor(() => expect(box().value).toBe(HEARD));
    expect(microphone.isOpen()).toBe(false);
  });

  it("asks for the microphone once, however often the button is pressed meanwhile", async () => {
    const { microphone } = await openChat({}, { ask: () => new Promise(() => {}) });
    await press("Dictate a question");
    await press("Dictate a question");
    expect(microphone.asked()).toBe(1);
  });
});

describe("leaving", () => {
  it("during a recording sends nothing and lets the microphone go", async () => {
    const { microphone, startRecording, pass, recordings } = await openChat();
    await startRecording();
    pass(2_000);
    expect(microphone.isOpen()).toBe(true);
    await leave();
    await waitFor(() => expect(microphone.isOpen()).toBe(false));
    expect(recordings()).toEqual([]);
  });

  it("before the microphone is given lets it go at once", async () => {
    const permission = lateAnswer();
    const { microphone } = await openChat({}, { ask: permission.answer });
    await press("Dictate a question");
    await leave();
    await permission.give();
    expect(microphone.given()).toBe(1);
    expect(microphone.isOpen()).toBe(false);
  });

  it("while a recording is transcribed gives that up", async () => {
    const { record, recordings } = await openChat({
      "POST /api/transcriptions": () => new Promise(() => {}),
    });
    await record();
    await waitFor(() => expect(recordings()).toHaveLength(1));
    await leave();
    expect(recordings()[0]?.givenUp).toBe(true);
    // It isn't a server that gave no answer.
    expect(screen.queryByRole("heading", { name: "Can't reach the Mac Studio" })).toBeNull();
  });
});

it("ends a recording and sends nothing when the server can't be reached", async () => {
  const { connection, microphone, startRecording, pass, recordings } = await openChat();
  await startRecording();
  pass(2_000);
  act(() => connection.set(false));
  await waitFor(() => expect(microphone.isOpen()).toBe(false));
  await press("Try again");
  expect(await isIdle()).toBeTruthy();
  expect(recordings()).toEqual([]);
  expect(screen.getByText(NOTE)).toBeTruthy();
});

describe("meanwhile", () => {
  it("John can type and ask while a recording runs, and dictate during the answer", async () => {
    const { startRecording, pass, questions, streams } = await openChat();
    await startRecording();
    await userEvent.type(box(), "What are my goals?{Enter}");
    await waitFor(() => expect(questions()).toHaveLength(1));
    expect(questions()).toMatchObject([{ question: "What are my goals?" }]);
    expect(button("Stop the answer")).toBeTruthy();
    expect(button("Stop recording")).toBeTruthy();

    pass(2_000);
    await press("Stop recording");
    await waitFor(() => expect(box().value).toBe(HEARD));
    // One that begins during the answer works too.
    await startRecording();
    pass(2_000);
    await press("Stop recording");
    await waitFor(() => expect(box().value).toBe(`${HEARD} ${HEARD}`));
    expect(questions()).toHaveLength(1);
    expect(streams).toHaveLength(1);
    expect(button("Stop the answer")).toBeTruthy();
  });

  it("John can ask and type while it is transcribed, and its text goes after his", async () => {
    const { answer, give } = lateAnswer();
    const { record, questions } = await openChat({ "POST /api/transcriptions": answer });
    await record();
    const working = await screen.findByRole("button", { name: "Transcribing" });
    expect(working.getAttribute("aria-disabled")).toBe("true");

    await userEvent.type(box(), "What are my goals?{Enter}");
    await waitFor(() => expect(questions()).toHaveLength(1));
    await userEvent.type(box(), "And then:");
    await give({ text: HEARD });
    await waitFor(() => expect(box().value).toBe(`And then: ${HEARD}`));
    expect(questions()).toHaveLength(1);
  });

  it("the focus stays in a dialog that John has opened, so that Return asks nothing", async () => {
    const { answer, give } = lateAnswer();
    const { record, questions } = await openChat({ "POST /api/transcriptions": answer });
    await record();
    await press("Past conversations");
    const dialog = await screen.findByRole("dialog", { name: "Past conversations" });
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    await give({ text: HEARD });
    await waitFor(() => expect(screen.getByDisplayValue(HEARD)).toBeTruthy());
    expect(dialog.contains(document.activeElement)).toBe(true);
    await userEvent.keyboard("{Enter}");
    expect(questions()).toEqual([]);
  });
});
