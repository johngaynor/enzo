import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { TimeField, type TimeFieldProps } from "./TimeField.tsx";

/** Holds the time, as a screen does, so that it can be changed in the gallery. */
function Example({ value, ...props }: Omit<TimeFieldProps, "onValueChange">) {
  const [time, setTime] = useState(value);
  return <TimeField {...props} value={time} onValueChange={setTime} />;
}

export const timeFieldGallery: GalleryEntry = {
  name: "TimeField",
  summary: "Asks for a time of day, in the device's own time field.",
  examples: [
    {
      label: "Empty",
      render: () => <Example label="Start time" value="" />,
    },
    {
      label: "Filled",
      render: () => <Example label="Start time" value="13:05" />,
    },
    {
      label: "With an error",
      render: () => <Example label="End time" value="" error="Enter an end time." />,
    },
    {
      label: "Disabled",
      render: () => <Example label="End time" value="17:50" disabled />,
    },
  ],
};
