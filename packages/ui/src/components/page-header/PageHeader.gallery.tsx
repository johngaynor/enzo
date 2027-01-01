import { ChevronLeft, ChevronRight, History, Plus } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { buttonVariants } from "../button/Button.tsx";
import { PageHeader, PageHeaderButton } from "./PageHeader.tsx";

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
      label: "With the way back",
      render: () => (
        <div className="w-full">
          <PageHeader
            title="Yesterday"
            eyebrow={
              <>
                <a href="#today">Today</a>
                <ChevronRight />
                Wed 13 Jan
              </>
            }
            actions={
              <a href="#today" className={buttonVariants()}>
                Go to today
                <ChevronRight />
              </a>
            }
          />
        </div>
      ),
    },
    {
      label: "With buttons that are only icons on the phone, the first hidden on a wide window",
      render: () => (
        <div className="w-full">
          <PageHeader
            title="Chat"
            actions={
              <>
                <PageHeaderButton
                  icon={<History />}
                  label="Past conversations"
                  onClick={() => {}}
                  narrowOnly
                />
                <PageHeaderButton icon={<Plus />} label="New conversation" onClick={() => {}} />
              </>
            }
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
