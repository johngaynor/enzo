import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatAnswer } from "./ChatAnswer.tsx";

export const chatAnswerGallery: GalleryEntry = {
  name: "ChatAnswer",
  summary: "Shows Enzo's answer in a chat, and what it was made from.",
  examples: [
    {
      label: "With a source",
      render: () => (
        <ChatAnswer source="From: your goals, and the deliverables of Run a half marathon">
          <p>
            3 of 5 deliverables are finished, and the goal is on pace. Its target date is 1 June.
          </p>
        </ChatAnswer>
      ),
    },
    {
      label: "With a list",
      render: () => (
        <ChatAnswer source="From: the deliverables and tasks of Run a half marathon">
          <p>Two deliverables are left.</p>
          <ul>
            <li>
              <span>Complete a 10-mile run</span>
              <span>Due 15 Apr · 2 open tasks</span>
            </li>
            <li>
              <span>Run the race</span>
              <span>Due 1 June · no tasks yet</span>
            </li>
          </ul>
          <p>Neither of the open tasks is planned for a day.</p>
        </ChatAnswer>
      ),
    },
    {
      label: "Without a source",
      render: () => (
        <ChatAnswer>
          <p>Enzo can only answer questions about your goals, deliverables and tasks.</p>
        </ChatAnswer>
      ),
    },
  ],
};
