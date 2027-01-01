import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { QuickAdd, type QuickAddProps } from "./QuickAdd.tsx";

/** Keeps what is typed, as a screen does. */
function Example({ start = "", ...props }: { start?: string } & Partial<QuickAddProps>) {
  const [value, setValue] = useState(start);
  return (
    <QuickAdd
      label="New task for today"
      placeholder="Add a task for today"
      submitLabel="Add task"
      value={value}
      onValueChange={setValue}
      onSubmit={() => setValue("")}
      {...props}
    />
  );
}

export const quickAddGallery: GalleryEntry = {
  name: "QuickAdd",
  summary: "Adds one thing to a list by its title, without leaving the page.",
  examples: [
    { label: "Empty", render: () => <Example /> },
    { label: "With an error", render: () => <Example error="Enter a title." /> },
    { label: "While saving", render: () => <Example start="Order a desk lamp" pending /> },
  ],
};
