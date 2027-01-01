import type { GalleryEntry } from "../../gallery/entry.ts";
import { TextArea } from "./TextArea.tsx";

export const textAreaGallery: GalleryEntry = {
  name: "TextArea",
  summary: "Asks for a few sentences, and says what is wrong with them.",
  examples: [
    {
      label: "Empty",
      render: () => (
        <TextArea label="Why (optional)" placeholder="What makes this goal worth the time" />
      ),
    },
    {
      label: "Filled",
      render: () => (
        <TextArea
          label="Why (optional)"
          defaultValue="To prove I can train for something for three months."
        />
      ),
    },
    {
      label: "With a hint",
      render: () => (
        <TextArea
          label="Notes (optional)"
          hint="Shown on the goal's page."
          defaultValue="Flat course. Start slowly and keep the last 3 km for the end."
        />
      ),
    },
    {
      label: "With an error",
      render: () => <TextArea label="Why" error="Enter a reason." />,
    },
    {
      label: "With a hint and an error",
      render: () => (
        <TextArea label="Why" hint="Shown on the goal's page." error="Enter a reason." />
      ),
    },
    {
      label: "Hidden label",
      render: () => <TextArea label="Notes" hideLabel placeholder="Add notes" />,
    },
    {
      label: "Disabled",
      render: () => (
        <TextArea
          label="Notes (optional)"
          defaultValue="Write the opening scene again once chapter 3 is done."
          disabled
        />
      ),
    },
  ],
};
