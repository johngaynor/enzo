import type { GalleryEntry } from "../../gallery/entry.ts";
import { TextField } from "./TextField.tsx";

export const textFieldGallery: GalleryEntry = {
  name: "TextField",
  summary: "Asks for one line of text, and says what is wrong with it.",
  examples: [
    {
      label: "Empty",
      render: () => <TextField label="Title" placeholder="Run a half marathon" />,
    },
    {
      label: "Filled",
      render: () => <TextField label="Title" defaultValue="Run 6 miles" />,
    },
    {
      label: "With a hint",
      render: () => (
        <TextField
          label="Title"
          hint="Shown on Today and in the day's snapshot."
          defaultValue="Spanish lesson 14"
        />
      ),
    },
    {
      label: "With an error",
      render: () => <TextField label="Title" error="Enter a title." />,
    },
    {
      label: "With a hint and an error",
      render: () => (
        <TextField
          label="Title"
          hint="Shown on Today and in the day's snapshot."
          error="Enter a title."
        />
      ),
    },
    {
      label: "Hidden label",
      render: () => (
        <TextField label="New task for today" hideLabel placeholder="Add a task for today" />
      ),
    },
    {
      label: "Disabled",
      render: () => (
        <TextField label="Title" defaultValue="Write 800 words of chapter 3" disabled />
      ),
    },
  ],
};
