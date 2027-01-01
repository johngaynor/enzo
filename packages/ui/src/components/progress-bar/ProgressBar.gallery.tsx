import type { GalleryEntry } from "../../gallery/entry.ts";
import { ProgressBar } from "./ProgressBar.tsx";

const example = (label: string, done: number, total: number) => ({
  label,
  render: () => (
    <div className="w-full">
      <ProgressBar done={done} total={total} label="Deliverables finished" />
    </div>
  ),
});

export const progressBarGallery: GalleryEntry = {
  name: "ProgressBar",
  summary: "How many of a set are finished, as a bar with its count.",
  examples: [
    example("None finished", 0, 3),
    example("Some finished", 2, 5),
    example("All finished", 5, 5),
    example("Nothing to finish", 0, 0),
    example("More than planned", 7, 5),
  ],
};
