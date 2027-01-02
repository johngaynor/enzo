import type { GalleryEntry } from "../../gallery/entry.ts";
import { ChatProposal, type ChatProposalProps } from "./ChatProposal.tsx";

const physio = { id: 1, text: 'Add the task "Book the physio" on Wed 6 Jan' };
const shoes = { id: 2, text: 'Add the task "Buy running shoes" with no day' };
const novels = {
  id: 3,
  text: 'Delete the goal "Read six novels", with its 2 deliverables. Their 5 tasks stay, under no deliverable.',
};

function Example(props: Partial<ChatProposalProps>) {
  return <ChatProposal changes={[physio]} onConfirm={() => {}} onCancel={() => {}} {...props} />;
}

export const chatProposalGallery: GalleryEntry = {
  name: "ChatProposal",
  summary: "What an answer in a chat would change, to confirm or cancel, and then to undo.",
  examples: [
    { label: "Waiting", render: () => <Example /> },
    { label: "Several changes", render: () => <Example changes={[physio, shoes]} /> },
    { label: "Delete", render: () => <Example changes={[novels]} destructive /> },
    { label: "Busy", render: () => <Example busy /> },
    {
      label: "Refused",
      render: () => <Example error="Enzo's proposal couldn't be confirmed. That day is frozen." />,
    },
    { label: "Confirmed", render: () => <Example outcome="Confirmed" /> },
    { label: "Cancelled", render: () => <Example outcome="Cancelled" /> },
    { label: "Can be undone", render: () => <Example outcome="Confirmed" onUndo={() => {}} /> },
    {
      label: "Undo refused",
      render: () => (
        <Example
          outcome="Confirmed"
          onUndo={() => {}}
          error={
            "Enzo's changes couldn't be undone. Can't undo: the task \"Book the physio\" has changed since."
          }
        />
      ),
    },
    { label: "Undone", render: () => <Example outcome="Undone" /> },
  ],
};
