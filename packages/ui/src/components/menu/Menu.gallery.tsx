import { ArrowRight, Calendar, Pencil } from "lucide-react";
import { type ReactElement, useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { List, ListRow } from "../list-row/ListRow.tsx";
import { Menu } from "./Menu.tsx";

type Action = { label: string; icon: ReactElement } | { label: string; destructive: true };

const edit: Action = { label: "Edit task", icon: <Pencil /> };
const moveToTomorrow: Action = { label: "Move to tomorrow", icon: <ArrowRight /> };

/** A row with a menu at its end, and a line under it that names what was picked. */
function Example({ title, actions }: { title: string; actions: Action[] }) {
  const [picked, setPicked] = useState<string>();

  return (
    <div className="flex w-full flex-col gap-2">
      <List>
        <ListRow
          title={title}
          after={
            <Menu
              label={`Open the menu for ${title}`}
              items={actions.map((action) => ({
                ...action,
                onSelect: () => setPicked(action.label),
              }))}
            />
          }
        />
      </List>
      <p className="text-ui text-muted-foreground">
        {picked ? `Picked: ${picked}.` : "Nothing picked yet."}
      </p>
    </div>
  );
}

export const menuGallery: GalleryEntry = {
  name: "Menu",
  summary: "The actions of a row, behind one small button.",
  examples: [
    {
      label: "At the end of a row",
      render: () => (
        <Example
          title="Run 6 miles"
          actions={[
            edit,
            moveToTomorrow,
            { label: "Move to another day", icon: <Calendar /> },
            { label: "Delete task", destructive: true },
          ]}
        />
      ),
    },
    {
      label: "No destructive item",
      render: () => <Example title="Call the dentist" actions={[edit, moveToTomorrow]} />,
    },
  ],
};
