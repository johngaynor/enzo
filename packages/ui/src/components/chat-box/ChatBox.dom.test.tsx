// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatBox } from "./ChatBox.tsx";

type Calls = { onSend: (text: string) => void; onStop: () => void };

/** A screen that keeps what is typed, empties it once sent, and is no longer busy once stopped. */
function Screen({
  start,
  startBusy,
  onSend,
  onStop,
}: Calls & { start: string; startBusy: boolean }) {
  const [value, setValue] = useState(start);
  const [busy, setBusy] = useState(startBusy);
  return (
    <ChatBox
      label="Ask Enzo"
      value={value}
      onValueChange={setValue}
      onSend={(text) => {
        onSend(text);
        setValue("");
      }}
      onStop={() => {
        onStop();
        setBusy(false);
      }}
      busy={busy}
    />
  );
}

const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Ask Enzo" });
const button = () => screen.getByRole<HTMLButtonElement>("button");

function open({ start = "", busy = false } = {}) {
  const onSend = vi.fn();
  const onStop = vi.fn();
  render(<Screen start={start} startBusy={busy} onSend={onSend} onStop={onStop} />);
  return { onSend, onStop, user: userEvent.setup() };
}

afterEach(cleanup);

describe("ChatBox, used", () => {
  it.each(["Return", "the button"])("sends the text as typed, once, by %s", async (by) => {
    const { onSend, user } = open();
    await user.type(box(), " What is left? ");
    if (by === "Return") {
      await user.keyboard("{Enter}");
    } else {
      await user.click(button());
    }
    expect(onSend.mock.calls).toEqual([[" What is left? "]]);
    expect(box().value).toBe("");
  });

  it.each(["", "   ", "\n\n"])("can't send %j", async (start) => {
    const { onSend, user } = open({ start });
    await user.type(box(), "{Enter}");
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe(start);
    expect(button().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button());
    expect(onSend).not.toHaveBeenCalled();
  });

  it("adds a line by Shift and Return", async () => {
    const { onSend, user } = open();
    await user.type(box(), "What is left?{Shift>}{Enter}{/Shift}And by when?");
    expect(box().value).toBe("What is left?\nAnd by when?");
    expect(onSend).not.toHaveBeenCalled();
  });

  it.each([
    { on: "the text area", part: box },
    { on: "the button", part: button },
  ])("ignores a held Return on $on", ({ part }) => {
    const { onSend, onStop } = open({ start: "What is left?" });
    // `fireEvent` gives false for an event that was prevented.
    expect(fireEvent.keyDown(part(), { key: "Enter", repeat: true })).toBe(false);
    expect(onSend).not.toHaveBeenCalled();
    expect(onStop).not.toHaveBeenCalled();
  });

  it.each([
    { browser: "most browsers", sign: { isComposing: true } },
    { browser: "Safari", sign: { keyCode: 229 } },
  ])("leaves the Return that ends a composed word alone, in $browser", ({ sign }) => {
    const { onSend } = open({ start: "What is left?" });
    fireEvent.keyDown(box(), { key: "Enter", ...sign });
    expect(onSend).not.toHaveBeenCalled();
  });

  it("can be typed in but not sent while busy", async () => {
    const { onSend, onStop, user } = open({ busy: true });
    await user.type(box(), "And by when?{Enter}");
    expect(box().value).toBe("And by when?");
    expect(onSend).not.toHaveBeenCalled();
    expect(onStop).not.toHaveBeenCalled();
  });

  it.each(["click", "dblClick"] as const)("stops and keeps the text by a %s", async (press) => {
    const { onSend, onStop, user } = open({ start: "And by when?", busy: true });
    await user[press](button());
    expect(onStop).toHaveBeenCalledTimes(1);
    expect(onSend).not.toHaveBeenCalled();
    expect(box().value).toBe("And by when?");
    expect(button().getAttribute("aria-label")).toBe("Send question");
  });

  it.each([
    { by: "the pointer", press: () => fireEvent.pointerDown(button()), hold: () => {} },
    { by: "Space", press: () => fireEvent.keyDown(button(), { key: " " }), hold: () => {} },
    {
      by: "a held Space",
      press: () => fireEvent.keyDown(button(), { key: " " }),
      // The key repeats, also once the button has turned into Send.
      hold: () => fireEvent.keyDown(button(), { key: " ", repeat: true }),
    },
  ])("doesn't send when the answer ends during a press on Stop by $by", ({ press, hold }) => {
    const onSend = vi.fn();
    const shown = (busy: boolean) => (
      <ChatBox
        label="Ask Enzo"
        value="And by wh"
        onValueChange={() => {}}
        onSend={onSend}
        onStop={() => {}}
        busy={busy}
      />
    );
    const { rerender } = render(shown(true));
    press();
    rerender(shown(false));
    hold();
    fireEvent.click(button());
    expect(onSend).not.toHaveBeenCalled();

    // The next press is one on Send.
    press();
    fireEvent.click(button());
    expect(onSend).toHaveBeenCalledTimes(1);
  });

  it.each([
    { state: "idle", name: "Dictate a question", calls: { start: 1, stop: 0 } },
    { state: "recording", name: "Stop recording", calls: { start: 0, stop: 1 } },
    { state: "transcribing", name: "Transcribing", calls: { start: 0, stop: 0 } },
  ] as const)("takes a press on $name while $state", ({ state, name, calls }) => {
    const [onStart, onStop, onSend] = [vi.fn(), vi.fn(), vi.fn()];
    render(
      <ChatBox
        label="Ask Enzo"
        value="What is left?"
        onValueChange={() => {}}
        onSend={onSend}
        onStop={() => {}}
        dictation={{ state, onStart, onStop }}
      />,
    );
    const mic = screen.getByRole("button", { name });
    fireEvent.click(mic);
    expect(onStart).toHaveBeenCalledTimes(calls.start);
    expect(onStop).toHaveBeenCalledTimes(calls.stop);
    expect(onSend).not.toHaveBeenCalled();
    // A held Enter would end a recording right after it began.
    expect(fireEvent.keyDown(mic, { key: "Enter", repeat: true })).toBe(false);
  });

  it("keeps the focus on the button when Stop leaves nothing to send", async () => {
    const { onSend, user } = open({ busy: true });
    await user.click(button());
    expect(document.activeElement).toBe(button());
    // A browser takes the focus off a button with this attribute.
    expect(button().hasAttribute("disabled")).toBe(false);
    expect(button().getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button());
    expect(onSend).not.toHaveBeenCalled();
  });
});
