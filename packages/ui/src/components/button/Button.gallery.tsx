import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "./Button.tsx";

export const buttonGallery: GalleryEntry = {
  name: "Button",
  summary: "Starts an action. One primary per screen; everything else is secondary or quieter.",
  examples: [
    {
      label: "Looks",
      render: () => (
        <>
          <Button variant="primary">Add task</Button>
          <Button>Edit goal</Button>
          <Button variant="outline">Move date</Button>
          <Button variant="ghost">Cancel</Button>
          <Button variant="destructive">Delete goal</Button>
        </>
      ),
    },
    {
      label: "Disabled",
      render: () => (
        <>
          <Button variant="primary" disabled>
            Add task
          </Button>
          <Button disabled>Edit goal</Button>
        </>
      ),
    },
  ],
};
