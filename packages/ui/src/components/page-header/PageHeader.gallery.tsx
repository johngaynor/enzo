import { ChevronLeft } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { buttonVariants } from "../button/Button.tsx";
import { PageHeader } from "./PageHeader.tsx";

export const pageHeaderGallery: GalleryEntry = {
  name: "PageHeader",
  summary: "The top of a screen: its title, a small line above it and its actions.",
  examples: [
    {
      label: "With everything",
      render: () => (
        <div className="w-full">
          <PageHeader
            title="Today"
            eyebrow="Thu 14 Jan"
            actions={
              <a href="#yesterday" className={buttonVariants({ variant: "ghost" })}>
                <ChevronLeft />
                Open yesterday
              </a>
            }
            caption="Open until 12:00"
          />
        </div>
      ),
    },
    {
      label: "Only a title",
      render: () => (
        <div className="w-full">
          <PageHeader title="Settings" />
        </div>
      ),
    },
  ],
};
