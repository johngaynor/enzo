import { Ellipsis, GripVertical } from "lucide-react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { ProgressBar } from "../progress-bar/ProgressBar.tsx";
import { List, ListRow } from "./ListRow.tsx";

/** A task's row with its controls, which the caller of `ListRow` brings. */
function TaskRow({ title, detail, finished }: { title: string; detail: string; finished?: true }) {
  return (
    <ListRow
      title={title}
      detail={detail}
      finished={finished}
      before={
        <>
          <Button variant="ghost" size="icon" aria-label={`Move ${title}`}>
            <GripVertical />
          </Button>
          <label className="inline-flex items-center justify-center pointer-coarse:min-h-11 pointer-coarse:min-w-11">
            <input
              type="checkbox"
              defaultChecked={finished}
              className="size-4 rounded-sm accent-primary outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            />
            <span className="sr-only">{title}</span>
          </label>
        </>
      }
      after={
        <Button variant="ghost" size="icon" aria-label={`Open the menu for ${title}`}>
          <Ellipsis />
        </Button>
      }
    />
  );
}

export const listRowGallery: GalleryEntry = {
  name: "ListRow",
  summary: "One thing in a list: its title, a line of detail, and the controls around it.",
  examples: [
    {
      label: "Rows",
      render: () => (
        <div className="w-full">
          <List>
            <ListRow title="Renew the passport" />
            <ListRow title="Call the dentist" detail="Carried over 1 time" />
            <TaskRow title="Run 6 miles" detail="Complete a 10-mile run" finished />
            <TaskRow title="Write 800 words of chapter 3" detail="Chapter 3 draft" />
            <ListRow
              title="Run a half marathon"
              detail={<ProgressBar done={2} total={5} label="Deliverables finished" />}
            />
          </List>
        </div>
      ),
    },
    {
      label: "Long title",
      render: () => (
        <div className="w-full max-w-sm">
          <List>
            <ListRow
              title="Ask the race organisers whether the start has moved, and book a hotel within walking distance of it"
              after={<Button variant="ghost">Plan for today</Button>}
            />
          </List>
        </div>
      ),
    },
  ],
};
