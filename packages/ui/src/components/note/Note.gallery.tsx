import type { GalleryEntry } from "../../gallery/entry.ts";
import { Note } from "./Note.tsx";

export const noteGallery: GalleryEntry = {
  name: "Note",
  summary: "Says above a screen's cards how the screen works right now.",
  examples: [
    {
      label: "Above the tasks of yesterday",
      render: () => (
        <div className="w-full">
          <Note>
            Yesterday stays open until 12:00 today, then it is frozen. A task checked off here
            counts for Wed 13 Jan and leaves today's list.
          </Note>
        </div>
      ),
    },
  ],
};
