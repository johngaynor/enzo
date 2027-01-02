import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { RatingRow } from "./RatingRow.tsx";

/** Holds the pressed number, as a screen would, so that a press shows. */
function Example({ pressed, disabled }: { pressed: number | null; disabled?: boolean }) {
  const [value, setValue] = useState(pressed);
  return (
    <RatingRow
      label="Stress right now, from 1 (lowest) to 5 (highest)"
      name="Stress"
      value={value}
      onValueChange={setValue}
      disabled={disabled}
    />
  );
}

export const ratingRowGallery: GalleryEntry = {
  name: "RatingRow",
  summary: "Asks for a rating from 1 to 5. At most one is pressed.",
  examples: [
    { label: "None pressed", render: () => <Example pressed={null} /> },
    { label: "One pressed", render: () => <Example pressed={4} /> },
    { label: "Disabled", render: () => <Example pressed={4} disabled /> },
  ],
};
