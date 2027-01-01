import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Checkbox } from "../checkbox/Checkbox.tsx";
import { SortableList } from "./SortableList.tsx";

const tasks = [
  { id: 1, title: "Run 6 miles", detail: "Complete a 10-mile run" },
  { id: 2, title: "Write 800 words of chapter 3", detail: "Chapter 3 draft" },
  { id: 3, title: "Spanish lesson 14" },
  { id: 4, title: "Call the dentist", detail: "Carried over 1 time" },
];

/** A list that keeps its order and its checked boxes, as a screen would. */
function Tasks({ saving }: { saving?: string }) {
  const [order, setOrder] = useState(tasks.map(({ id }) => id));
  const [done, setDone] = useState([1]);

  return (
    <div className="w-full">
      <SortableList
        onReorder={setOrder}
        pending={
          saving
            ? { title: saving, before: <Checkbox label={saving} checked={false} disabled /> }
            : undefined
        }
        items={order.flatMap((id) =>
          tasks
            .filter((task) => task.id === id)
            .map(({ title, detail }) => ({
              id,
              name: title,
              row: {
                title,
                detail,
                finished: done.includes(id),
                before: (
                  <Checkbox
                    label={title}
                    checked={done.includes(id)}
                    onCheckedChange={(checked) =>
                      setDone((ids) => (checked ? [...ids, id] : ids.filter((one) => one !== id)))
                    }
                  />
                ),
              },
            })),
        )}
      />
    </div>
  );
}

export const sortableListGallery: GalleryEntry = {
  name: "SortableList",
  summary: "A list whose rows are put in order, by dragging a handle or by keyboard.",
  examples: [
    { label: "Tasks", render: () => <Tasks /> },
    { label: "While a task is saved", render: () => <Tasks saving="Order a desk lamp" /> },
  ],
};
