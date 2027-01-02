import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChoicePicker } from "./ChoicePicker.tsx";

const contributors = ["Work", "Training", "Sleep", "Food", "Family", "Friends", "Money", "Health"];

const longName =
  "Getting everything ready for the spring conference and the week of travel that comes right after it";

/** Holds the pressed names, as a screen would, so that a press shows. */
function Example({
  choices = contributors,
  pressed = [],
  unavailable,
}: {
  choices?: string[];
  pressed?: string[];
  unavailable?: string[];
}) {
  const [value, setValue] = useState(pressed);
  return (
    <ChoicePicker
      label="What is adding to it"
      choices={choices}
      value={value}
      unavailable={unavailable}
      onValueChange={setValue}
    />
  );
}

export const choicePickerGallery: GalleryEntry = {
  name: "ChoicePicker",
  summary: "Asks for any number of choices out of a few that all show at once, or none.",
  examples: [
    { label: "None pressed", render: () => <Example /> },
    { label: "Several pressed", render: () => <Example pressed={["Work", "Sleep"]} /> },
    {
      label: "Some unavailable",
      render: () => <Example pressed={["Work"]} unavailable={["Work", "Training"]} />,
    },
    {
      label: "A very long name",
      render: () => <Example choices={[...contributors, longName]} pressed={[longName]} />,
    },
  ],
};
