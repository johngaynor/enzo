import type { GalleryEntry } from "../../gallery/entry.ts";
import { LevelMeter } from "./LevelMeter.tsx";

const example = (level: number) => ({
  label: `${level} of 5`,
  render: () => <LevelMeter label="Stress" level={level} />,
});

export const levelMeterGallery: GalleryEntry = {
  name: "LevelMeter",
  summary: "A rating of 1 to 5, as five small marks.",
  examples: [example(1), example(2), example(3), example(4), example(5)],
};
