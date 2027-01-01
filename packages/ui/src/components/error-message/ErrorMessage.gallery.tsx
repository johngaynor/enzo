import type { GalleryEntry } from "../../gallery/entry.ts";
import { ErrorMessage } from "./ErrorMessage.tsx";

export const errorMessageGallery: GalleryEntry = {
  name: "ErrorMessage",
  summary: "Says why a save was refused, in the server's own sentence.",
  examples: [
    {
      label: "A refused save",
      render: () => <ErrorMessage>Something went wrong on the server.</ErrorMessage>,
    },
  ],
};
