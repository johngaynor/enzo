import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatAnswer } from "../chat-answer/ChatAnswer.tsx";
import { ChatBox } from "../chat-box/ChatBox.tsx";
import { ChatQuestion } from "../chat-question/ChatQuestion.tsx";
import { List, ListRow } from "../list-row/ListRow.tsx";
import { ChatLayout, type ChatLayoutProps } from "./ChatLayout.tsx";

const pastConversations = (
  <List>
    <ListRow
      oneLine
      current
      title={
        <a href="#marathon" aria-current="true">
          How close am I to the half marathon?
        </a>
      }
      detail="Today"
    />
    <ListRow oneLine title={<a href="#goals">What are my active goals?</a>} detail="Thu 31 Dec" />
  </List>
);

/** Keeps what is typed, as a screen does. */
function Example({ side }: Pick<ChatLayoutProps, "side">) {
  const [value, setValue] = useState("");
  return (
    // The padding that the page layout has below a screen.
    <div className="w-full pb-6 md:pb-8">
      <ChatLayout
        label="Conversation"
        turns={1}
        side={side}
        box={
          <ChatBox
            label="Ask Enzo"
            placeholder="Ask about your goals and tasks"
            value={value}
            onValueChange={setValue}
            onSend={() => setValue("")}
            onStop={() => {}}
            note="Enzo changes your data only after you confirm."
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
  examples: [
    { label: "With an answer", render: () => <Example /> },
    {
      label: "With past conversations beside it on a wide window",
      render: () => <Example side={{ title: "Past conversations", children: pastConversations }} />,
    },
  ],
};
