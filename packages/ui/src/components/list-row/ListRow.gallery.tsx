import { Ellipsis } from "lucide-react";
import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { Checkbox } from "../checkbox/Checkbox.tsx";
import { ProgressBar } from "../progress-bar/ProgressBar.tsx";
import { StatusLabel } from "../status-label/StatusLabel.tsx";
import { List, ListRow, ListRowValue } from "./ListRow.tsx";

/** A task's row with its controls, which the caller of `ListRow` brings. */
function TaskRow({ title, detail, finished }: { title: string; detail: string; finished?: true }) {
  const [checked, setChecked] = useState(finished === true);

  return (
    <ListRow
      title={title}
      detail={detail}
      finished={checked}
      before={<Checkbox label={title} checked={checked} onCheckedChange={setChecked} />}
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
            <ListRow
              title="Book a sports massage"
              afterWide={<Button variant="ghost">Plan for today</Button>}
              after={
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label="Open the menu for Book a sports massage"
                >
                  <Ellipsis />
                </Button>
              }
            />
            <TaskRow title="Run 6 miles" detail="Complete a 10-mile run" finished />
            <TaskRow title="Write 800 words of chapter 3" detail="Chapter 3 draft" />
            <ListRow
              title="Run a half marathon"
              detail={<ProgressBar done={2} total={5} label="Deliverables finished" />}
            />
            <ListRow
              title={<a href="#kitchen">Repaint the kitchen</a>}
              detail="by 28 Feb · 5 of 5"
              after={<StatusLabel status="achieved" />}
            />
          </List>
        </div>
      ),
    },
    {
      label: "With a length",
      render: () => (
        <div className="w-full">
          <List>
            <ListRow title="08:02 to 11:37" after={<ListRowValue>3h 35m</ListRowValue>} />
            <ListRow
              title="13:05 to now"
              after={
                <>
                  <StatusLabel status="running" />
                  <ListRowValue>1h 37m</ListRowValue>
                </>
              }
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
