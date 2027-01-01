import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatStatus } from "./ChatStatus.tsx";

export const chatStatusGallery: GalleryEntry = {
  name: "ChatStatus",
  summary: "Says what is being done while an answer is in progress.",
  examples: [
    { label: "Reading", render: () => <ChatStatus>Reading Run a half marathon</ChatStatus> },
  ],
};
