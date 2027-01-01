import type { GalleryEntry } from "../../gallery/entry.ts";
import { buttonVariants } from "../button/Button.tsx";
import { Card } from "../card/Card.tsx";
import { Loader } from "../loader/Loader.tsx";
import { EmptyState } from "./EmptyState.tsx";

export const emptyStateGallery: GalleryEntry = {
  name: "EmptyState",
  summary: "Says in one plain sentence that there is nothing here, with an optional action.",
  examples: [
    {
      label: "With an action",
      render: () => (
        <div className="w-full">
          <Card>
            <EmptyState
              action={
                <a href="#goals" className={buttonVariants()}>
                  Open goals
                </a>
              }
            >
              No tasks planned for today.
            </EmptyState>
          </Card>
        </div>
      ),
    },
    {
      label: "Without an action",
      render: () => (
        <div className="w-full">
          <Card>
            <EmptyState>No deliverables due this week.</EmptyState>
          </Card>
        </div>
      ),
    },
    {
      label: "With a mark",
      render: () => (
        <div className="w-full">
          <Card>
            <EmptyState mark={<Loader label="Loading" />}>Loading…</EmptyState>
          </Card>
        </div>
      ),
    },
  ],
};
