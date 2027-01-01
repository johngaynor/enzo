import type { GalleryEntry } from "../../gallery/entry.ts";
import { LabelledText } from "./LabelledText.tsx";

export const labelledTextGallery: GalleryEntry = {
  name: "LabelledText",
  summary: "A paragraph to read under a small label, such as why a goal matters.",
  examples: [
    {
      label: "A goal's why",
      render: () => (
        <div className="w-full max-w-80">
          <LabelledText label="Why">
            To prove I can train for something for three months.
          </LabelledText>
        </div>
      ),
    },
  ],
};
