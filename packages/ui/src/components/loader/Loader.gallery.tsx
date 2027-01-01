import type { GalleryEntry } from "../../gallery/entry.ts";
import { Loader } from "./Loader.tsx";

export const loaderGallery: GalleryEntry = {
  name: "Loader",
  summary: "A wait of unknown length, shown where the content is loading.",
  examples: [
    {
      label: "Beside a line of text",
      render: () => (
        <>
          <Loader size="small" label="Loading goals" />
          <p className="text-ui text-muted-foreground">Loading goals</p>
        </>
      ),
    },
    { label: "In a card", render: () => <Loader label="Loading today" /> },
    {
      label: "On an empty screen",
      render: () => <Loader size="large" label="Loading timeline" />,
    },
  ],
};
