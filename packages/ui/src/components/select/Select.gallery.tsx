import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Select, type SelectProps } from "./Select.tsx";

const goals = [
  { value: "half-marathon", label: "Run a half marathon" },
  { value: "first-draft", label: "Finish the first draft of the book" },
  { value: "spanish", label: "Hold a conversation in Spanish" },
];

const days = [
  { value: "monday", label: "Monday" },
  { value: "sunday", label: "Sunday" },
];

/** A select that keeps its own pick, as a screen would, so that picking works here. */
function Example({
  picked,
  ...props
}: Omit<SelectProps, "value" | "onValueChange"> & { picked: string | null }) {
  const [value, setValue] = useState(picked);
  return <Select {...props} value={value} onValueChange={setValue} />;
}

export const selectGallery: GalleryEntry = {
  name: "Select",
  summary: "Picks one from a short list.",
  examples: [
    {
      label: "Picked",
      render: () => (
        <div className="w-full max-w-sm">
          <Example label="Goal" options={goals} picked="half-marathon" />
        </div>
      ),
    },
    {
      label: "Nothing picked",
      render: () => (
        <div className="w-full max-w-sm">
          <Example label="Goal" options={goals} picked={null} placeholder="Pick a goal" />
        </div>
      ),
    },
    {
      label: "Long label in a narrow box",
      render: () => (
        <div className="w-40">
          <Example label="Goal" options={goals} picked="first-draft" />
        </div>
      ),
    },
    {
      label: "Hidden label",
      render: () => (
        <div className="flex w-full items-center justify-between gap-4">
          <span className="text-ui font-medium">Week starts on</span>
          <Example label="Week starts on" hideLabel options={days} picked="monday" />
        </div>
      ),
    },
    {
      label: "Disabled",
      render: () => (
        <div className="w-full max-w-sm">
          <Example label="Goal" options={goals} picked="half-marathon" disabled />
        </div>
      ),
    },
  ],
};
