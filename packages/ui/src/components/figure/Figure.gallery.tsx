import type { GalleryEntry } from "../../gallery/entry.ts";
import { Figure } from "./Figure.tsx";

export const figureGallery: GalleryEntry = {
  name: "Figure",
  summary: "Shows a count large over its label, such as the tasks done in a week.",
  examples: [
    {
      label: "Large, with an eyebrow",
      render: () => (
        <Figure
          size="large"
          eyebrow="Weekly snapshot · 4 to 10 Jan"
          value="31 of 38"
          label="Tasks done"
        />
      ),
    },
    {
      label: "Default",
      render: () => <Figure value="14 of 24" label="Tasks done" />,
    },
    {
      label: "Empty value",
      render: () => <Figure value="–" label="Deliverables finished" />,
    },
  ],
};
