import { useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { Confirmation, type ConfirmationProps } from "./Confirmation.tsx";

type ExampleProps = Pick<
  ConfirmationProps,
  "title" | "children" | "confirmLabel" | "destructive"
> & {
  /** What the line says before and after a confirm. */
  before: string;
  after: string;
  /** Offers to drop the goal instead. */
  canDrop?: boolean;
};

/** A button that opens a confirmation, and a line under it that says what was done. */
function Example({ before, after, canDrop, ...confirmation }: ExampleProps) {
  const [open, setOpen] = useState(false);
  const [done, setDone] = useState(before);
  return (
    <div className="flex flex-col items-start gap-2">
      <Button onClick={() => setOpen(true)}>{confirmation.confirmLabel}</Button>
      <p className="text-ui text-muted-foreground">{done}</p>
      <Confirmation
        {...confirmation}
        open={open}
        onOpenChange={setOpen}
        onConfirm={() => setDone(after)}
        alternative={
          canDrop ? { label: "Drop goal", onSelect: () => setDone("Dropped") } : undefined
        }
      />
    </div>
  );
}

export const confirmationGallery: GalleryEntry = {
  name: "Confirmation",
  summary: "Asks before a delete, and says what goes with it.",
  examples: [
    {
      label: "Delete a goal",
      render: () => (
        <Example
          title="Delete this goal?"
          confirmLabel="Delete goal"
          before="Not deleted"
          after="Deleted"
          canDrop
        >
          <p>
            Run a half marathon and its 5 deliverables will be deleted. Their 19 tasks stay as
            standalone tasks. Past snapshots keep their own copy and do not change.
          </p>
          <p>To keep the goal in the records, drop it instead.</p>
        </Example>
      ),
    },
    {
      label: "Delete a deliverable",
      render: () => (
        <Example
          title="Delete this deliverable?"
          confirmLabel="Delete deliverable"
          before="Not deleted"
          after="Deleted"
        >
          Complete a 10-mile run will be deleted. Its 7 tasks stay as standalone tasks. Past
          snapshots do not change.
        </Example>
      ),
    },
    {
      label: "Drop a goal",
      render: () => (
        <Example
          title="Drop this goal?"
          confirmLabel="Drop goal"
          destructive={false}
          before="Not dropped"
          after="Dropped"
        >
          Pass the Spanish B1 exam leaves the active lists and stays in the records as dropped.
        </Example>
      ),
    },
  ],
};
