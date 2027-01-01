import { buttonGallery } from "../components/button/Button.gallery.tsx";
import { listRowGallery } from "../components/list-row/ListRow.gallery.tsx";
import { progressBarGallery } from "../components/progress-bar/ProgressBar.gallery.tsx";
import { statusLabelGallery } from "../components/status-label/StatusLabel.gallery.tsx";
import type { GalleryEntry } from "./entry.ts";

/** Every component's gallery entry, in the order the gallery shows them. Add new ones here. */
export const entries: GalleryEntry[] = [
  buttonGallery,
  statusLabelGallery,
  listRowGallery,
  progressBarGallery,
];
