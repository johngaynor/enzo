import type { ReactNode } from "react";

/** What a component's `Name.gallery.tsx` exports, so the gallery can show it. */
export type GalleryEntry = {
  /** The component's name, as it is imported. */
  name: string;
  /** One sentence on what it is for. */
  summary: string;
  examples: { label: string; render: () => ReactNode }[];
};
