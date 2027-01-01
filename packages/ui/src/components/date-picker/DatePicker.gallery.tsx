import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { DatePicker, type DatePickerProps } from "./DatePicker.tsx";

/** Holds the picked day, as a screen would, so that a pick shows. */
function Example({
  day,
  ...props
}: { day: string } & Pick<DatePickerProps, "disabled" | "error" | "hideLabel">) {
  const [value, setValue] = useState(day);
  return (
    <DatePicker
      {...props}
      label="Target date"
      today="2027-01-12"
      value={value}
      onValueChange={setValue}
    />
  );
}

export const datePickerGallery: GalleryEntry = {
  name: "DatePicker",
  summary: "Shows a day, and opens a month to pick another from.",
  examples: [
    {
      label: "A day picked",
      render: () => <Example day="2027-01-14" />,
    },
    {
      label: "A day in another year",
      render: () => <Example day="2028-01-14" />,
    },
    {
      label: "No day picked",
      render: () => <Example day="" />,
    },
    {
      label: "With an error",
      render: () => <Example day="" error="Pick a target date." />,
    },
    {
      label: "Hidden label",
      render: () => <Example day="2027-01-14" hideLabel />,
    },
    {
      label: "Disabled",
      render: () => <Example day="2027-01-14" disabled />,
    },
  ],
};
