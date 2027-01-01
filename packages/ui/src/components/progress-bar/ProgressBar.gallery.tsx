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

/** With its words above the bar, as a screen brings them. */
const targetExample = (label: string, done: number, words: string) => ({
  label,
  render: () => (
    <div className="flex w-full flex-col gap-1.5">
      <span className="text-ui font-medium text-foreground">{words}</span>
      <ProgressBar
        done={done}
        total={50}
        target={40}
        valueText={words}
        label="Hours worked this week"
      />
    </div>
  ),
});

export const progressBarGallery: GalleryEntry = {
  name: "ProgressBar",
  summary:
    "How many of a set are finished, as a bar with its count, or an amount against a target.",
  examples: [
    example("None finished", 0, 3),
    example("Some finished", 2, 5),
    example("All finished", 5, 5),
    example("Nothing to finish", 0, 0),
    example("More than planned", 7, 5),
    targetExample("Under the target", 32.5, "32h 30m of 40h"),
    targetExample("At the target", 40, "40h of 40h"),
    targetExample("Over the target", 41, "41h of 40h"),
    targetExample("Nothing done against a target", 0, "0h of 40h"),
  ],
};
