import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatQuestion } from "./ChatQuestion.tsx";

export const chatQuestionGallery: GalleryEntry = {
  name: "ChatQuestion",
  summary: "Shows what John asked in a chat.",
  examples: [
    {
      label: "One line",
      render: () => <ChatQuestion>How close am I to the half marathon?</ChatQuestion>,
    },
    {
      label: "Several lines",
      render: () => (
        <ChatQuestion>
          {
            "What is left on the kitchen refit?\nLeave out the deliverables that are finished, and say which of the open tasks have no day yet."
          }
        </ChatQuestion>
      ),
    },
  ],
};
