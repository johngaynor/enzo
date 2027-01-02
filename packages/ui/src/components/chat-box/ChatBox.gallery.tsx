import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatQuestion } from "../chat-question/ChatQuestion.tsx";
import { ChatBox, type ChatBoxDictation, type ChatBoxProps } from "./ChatBox.tsx";

/** Keeps what is typed, as a screen does. */
function Example(props: Partial<ChatBoxProps>) {
  const [value, setValue] = useState("");
  return (
    <ChatBox
      label="Ask Enzo"
      placeholder="Ask about your goals and tasks"
      value={value}
      onValueChange={setValue}
      onSend={() => setValue("")}
      onStop={() => {}}
      {...props}
    />
  );
}

const dictation = (state: ChatBoxDictation["state"]): ChatBoxDictation => ({
  state,
  onStart: () => {},
  onStop: () => {},
});

/** Shows what was sent, and is busy with it until Stop. */
function TryIt() {
  const [sent, setSent] = useState("");
  const [busy, setBusy] = useState(false);
  const [value, setValue] = useState("");
  return (
    <div className="flex w-full flex-col gap-5">
      {sent ? <ChatQuestion>{sent}</ChatQuestion> : null}
      <Example
        value={value}
        onValueChange={setValue}
        onSend={(text) => {
          setSent(text);
          setValue("");
          setBusy(true);
        }}
        onStop={() => setBusy(false)}
        busy={busy}
      />
    </div>
  );
}

export const chatBoxGallery: GalleryEntry = {
  name: "ChatBox",
  summary: "Asks a question in a chat, and stops the answer while it is in progress.",
  examples: [
    { label: "Empty", render: () => <Example /> },
    {
      label: "With a note",
      render: () => <Example note="Enzo changes your data only after you confirm." />,
    },
    { label: "Answer in progress", render: () => <Example busy /> },
    { label: "Can dictate", render: () => <Example dictation={dictation("idle")} /> },
    { label: "Recording", render: () => <Example dictation={dictation("recording")} /> },
    { label: "Transcribing", render: () => <Example dictation={dictation("transcribing")} /> },
    { label: "Try it", render: () => <TryIt /> },
  ],
};
