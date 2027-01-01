import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatAnswer } from "../chat-answer/ChatAnswer.tsx";
import { ChatBox } from "../chat-box/ChatBox.tsx";
import { ChatQuestion } from "../chat-question/ChatQuestion.tsx";
import { ChatLayout } from "./ChatLayout.tsx";

/** Keeps what is typed, as a screen does. */
function Example() {
  const [value, setValue] = useState("");
  return (
    // The padding that the page layout has below a screen.
    <div className="w-full pb-6 md:pb-8">
      <ChatLayout
        label="Conversation"
        turns={1}
        box={
          <ChatBox
            label="Ask Enzo"
            placeholder="Ask about your goals and tasks"
            value={value}
            onValueChange={setValue}
            onSend={() => setValue("")}
            onStop={() => {}}
            note="Enzo can read your data and can't change it."
          />
        }
      >
        <ChatQuestion>How close am I to the half marathon?</ChatQuestion>
        <ChatAnswer source="From: your goals, and the deliverables of Run a half marathon">
          <p>3 of 5 deliverables are finished, and the goal is on pace.</p>
        </ChatAnswer>
      </ChatLayout>
    </div>
  );
}

export const chatLayoutGallery: GalleryEntry = {
  name: "ChatLayout",
  summary: "A conversation, with the box for the next question always in view below it.",
  examples: [{ label: "With an answer", render: () => <Example /> }],
};
