import type { GalleryEntry } from "../../gallery/entry.ts";
import { DetailList } from "./DetailList.tsx";

export const detailListGallery: GalleryEntry = {
  name: "DetailList",
  summary: "Labelled facts about one thing, such as the dates of a deliverable.",
  examples: [
    {
      label: "With a link and text",
      render: () => (
        <div className="w-full max-w-80">
          <DetailList
            details={[
              { label: "Goal", value: <a href="#goal">Run a half marathon</a> },
              { label: "Start date", value: "Mon 4 Jan" },
              { label: "Due date", value: "Sun 14 Feb" },
            ]}
          />
        </div>
      ),
    },
  ],
};
