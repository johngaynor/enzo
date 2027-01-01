import { type ReactNode, useState } from "react";
import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { DatePicker } from "../date-picker/DatePicker.tsx";
import { TextArea } from "../text-area/TextArea.tsx";
import { TextField } from "../text-field/TextField.tsx";
import { Dialog } from "./Dialog.tsx";

/** A button that opens a dialog of the same name, as a screen would. Submitting only closes it. */
function Example({
  title,
  submit,
  children,
}: {
  title: string;
  submit: string;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{title}</Button>
      <Dialog
        open={open}
        onOpenChange={setOpen}
        title={title}
        onSubmit={close}
        actions={
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button variant="primary" type="submit">
              {submit}
            </Button>
          </>
        }
      >
        {children}
      </Dialog>
    </>
  );
}

/** Holds the picked day, as a screen would, so that a pick shows. */
function TargetDate() {
  const [day, setDay] = useState("2027-03-28");
  return <DatePicker label="Target date" today="2027-01-12" value={day} onValueChange={setDay} />;
}

const lessons = Array.from({ length: 30 }, (_, index) => `Lesson ${index + 1}`);

export const dialogGallery: GalleryEntry = {
  name: "Dialog",
  summary: "Asks for what a screen needs, over the page.",
  examples: [
    {
      label: "With a form",
      render: () => (
        <Example title="Add goal" submit="Add goal">
          <TextField label="Title" defaultValue="Run a half marathon" />
          <TextArea
            label="Why (optional)"
            defaultValue="To prove I can train for something for three months."
          />
          <TargetDate />
        </Example>
      ),
    },
    {
      label: "With an error",
      render: () => (
        <Example title="Edit task" submit="Save task">
          <TextField label="Title" error="Enter a title." />
        </Example>
      ),
    },
    {
      label: "Taller than the window",
      render: () => (
        <Example title="Name lessons" submit="Name lessons">
          {lessons.map((lesson) => (
            <TextField key={lesson} label={lesson} />
          ))}
        </Example>
      ),
    },
  ],
};
