import { ArrowUp, Mic, Square } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { entries } from "../../gallery/entries.ts";
import { Loader } from "../loader/Loader.tsx";
import { RunningMark } from "../status-label/StatusLabel.tsx";
import { ChatBox, type ChatBoxProps } from "./ChatBox.tsx";

/** The opening tag of the part with this `data-slot`, or nothing when it isn't there. */
const tagOf = (html: string, slot: string) =>
  html.match(new RegExp(`<[^>]*\\sdata-slot="${slot}"[^>]*>`))?.[0];

/** An attribute of that part, or nothing when the part or the attribute isn't there. */
const attr = (html: string, slot: string, name: string) =>
  tagOf(html, slot)?.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1];

const classesOf = (html: string, slot: string) => attr(html, slot, "class")?.split(" ") ?? [];

const show = (props: Partial<ChatBoxProps> = {}) =>
  renderToStaticMarkup(
    <ChatBox
      label="Ask Enzo"
      value="What is left?"
      onValueChange={() => {}}
      onSend={() => {}}
      onStop={() => {}}
      {...props}
    />,
  );

describe("ChatBox", () => {
  it("names the text area for a screen reader only", () => {
    const html = show({ placeholder: "Ask about your goals" });
    expect(html).toContain(">Ask Enzo</label>");
    expect(classesOf(html, "field-label")).toContain("sr-only");
    expect(attr(html, "chat-box-text", "id")).toBeTruthy();
    expect(attr(html, "field-label", "for")).toBe(attr(html, "chat-box-text", "id"));
    expect(attr(html, "chat-box-text", "placeholder")).toBe("Ask about your goals");
  });

  it("shows a small note under the box, which describes the text area", () => {
    const html = show({ note: "Enzo can read your data." });
    expect(html).toMatch(/>Enzo can read your data.<\/p><\/div>$/);
    // A long path in it wraps on a phone.
    expect(classesOf(html, "field-hint")).toEqual(
      expect.arrayContaining(["text-xs", "wrap-anywhere"]),
    );
    expect(attr(html, "field-hint", "id")).toBeTruthy();
    expect(attr(html, "chat-box-text", "aria-describedby")).toBe(attr(html, "field-hint", "id"));

    expect(tagOf(show(), "field-hint")).toBeUndefined();
    expect(attr(show(), "chat-box-text", "aria-describedby")).toBeUndefined();
  });

  it.each([
    { busy: false, name: "Send question", look: "bg-primary", icon: <ArrowUp /> },
    { busy: true, name: "Stop the answer", look: "bg-secondary", icon: <Square /> },
  ])("has one button, $name, when busy is $busy", ({ busy, name, look, icon }) => {
    const html = show({ busy });
    const shapes = renderToStaticMarkup(icon);
    expect(html.match(/<button/g)).toHaveLength(1);
    expect(attr(html, "button", "aria-label")).toBe(name);
    // Never a submit button, which would send when Stop turns back into it.
    expect(attr(html, "button", "type")).toBe("button");
    expect(attr(html, "button", "disabled")).toBeUndefined();
    expect(classesOf(html, "button")).toEqual(
      expect.arrayContaining([look, "pointer-coarse:min-h-11", "pointer-coarse:min-w-11"]),
    );
    // The icon's shapes, whatever size, stroke or class its `<svg>` has.
    expect(html).toContain(shapes.slice(shapes.indexOf(">")));
  });

  it.each([
    { state: "idle", name: "Dictate a question", look: "hover:bg-accent", shows: <Mic /> },
    { state: "recording", name: "Stop recording", look: "bg-secondary", shows: <RunningMark /> },
    {
      state: "transcribing",
      name: "Transcribing",
      look: "hover:bg-accent",
      shows: <Loader label="Transcribing" size="small" />,
    },
  ] as const)("has $name before Send while $state", ({ state, name, look, shows }) => {
    const html = show({ dictation: { state, onStart: () => {}, onStop: () => {} } });
    const buttons = [...html.matchAll(/<button.*?<\/button>/g)].map(([button]) => button);
    expect(buttons.map((button) => attr(button, "button", "aria-label"))).toEqual([
      name,
      "Send question",
    ]);
    const [mic = "", send = ""] = buttons;
    expect(attr(mic, "button", "type")).toBe("button");
    expect(attr(mic, "button", "aria-disabled")).toBe(String(state === "transcribing"));
    // As big as Send, also for a finger.
    const sizes = (button: string) =>
      classesOf(button, "button").filter((name) => /(^|:)(min-)?[hw]-/.test(name));
    expect(sizes(mic)).toContain("pointer-coarse:min-h-11");
    expect(sizes(mic)).toEqual(sizes(send));
    expect(classesOf(mic, "button")).toContain(look);
    const shapes = renderToStaticMarkup(shows);
    expect(mic).toContain(state === "idle" ? shapes.slice(shapes.indexOf(">")) : shapes);
  });

  it("shows the focus ring around the whole box while the text area has the focus", () => {
    const html = show();
    expect(classesOf(html, "chat-box-edge")).toEqual(
      expect.arrayContaining([
        "border-input",
        "has-[textarea:focus-visible]:ring-2",
        "has-[textarea:focus-visible]:ring-ring",
      ]),
    );
    expect(classesOf(html, "chat-box-text")).toContain("outline-none");
  });

  it("starts at one line, grows to six and then scrolls, with no drag handle", () => {
    const html = show();
    expect(attr(html, "chat-box-text", "rows")).toBe("1");
    expect(classesOf(html, "chat-box-text")).toEqual(
      expect.arrayContaining([
        "field-sizing-content",
        "resize-none",
        // One line is as high as the button. Five more go on top.
        "max-h-[calc(var(--control-h)+5lh)]",
        "pointer-coarse:max-h-[calc(--spacing(11)+5lh)]",
        "text-sm",
        "pointer-coarse:text-base",
      ]),
    );
  });

  it("has every state in the gallery", () => {
    const examples = entries.find((entry) => entry.name === "ChatBox")?.examples ?? [];
    const states = examples.map(({ label, render }) => {
      const html = renderToStaticMarkup(render());
      return {
        label,
        note: tagOf(html, "field-hint") !== undefined,
        buttons: [...html.matchAll(/<button[^>]*\saria-label="([^"]*)"/g)].map(([, name]) => name),
      };
    });
    const send = "Send question";
    expect(states).toEqual([
      { label: "Empty", note: false, buttons: [send] },
      { label: "With a note", note: true, buttons: [send] },
      { label: "Answer in progress", note: false, buttons: ["Stop the answer"] },
      { label: "Can dictate", note: false, buttons: ["Dictate a question", send] },
      { label: "Recording", note: false, buttons: ["Stop recording", send] },
      { label: "Transcribing", note: false, buttons: ["Transcribing", send] },
      { label: "Try it", note: false, buttons: [send] },
    ]);
  });
});
