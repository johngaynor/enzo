import type { GalleryEntry } from "../../gallery/entry.ts";
import { Button } from "../button/Button.tsx";
import { ToastProvider, useToast } from "./Toast.tsx";

/** A button for each kind of toast. They share a provider, so that a new one takes the old one's place. */
function Examples() {
  const show = useToast();
  return (
    <>
      <Button onClick={() => show({ text: "Snapshot frozen." })}>Freeze snapshot</Button>
      <Button
        onClick={() =>
          show({
            text: "Spanish lesson 14 moved to Fri 15 Jan.",
            action: { label: "Undo move", onSelect: () => {} },
          })
        }
      >
        Move to Friday
      </Button>
      <Button
        onClick={() =>
          show({
            text: "First draft of chapter 3, with the notes from the writing group, moved from Tue 12 Jan to Tue 19 Jan, and its 4 open tasks moved with it.",
          })
        }
      >
        Move deliverable
      </Button>
    </>
  );
}

export const toastGallery: GalleryEntry = {
  name: "Toast",
  summary: "Reports what the app did, at the bottom of the window, and then goes by itself.",
  examples: [
    {
      label: "Plain, with an action, and a long text",
      render: () => (
        <ToastProvider>
          <Examples />
        </ToastProvider>
      ),
    },
  ],
};
