import type { NamedContributor } from "@enzo/shared";
import { Button, Dialog, ErrorMessage, TextField } from "@enzo/ui";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { useRenameStressContributor } from "../api/stressContributors.ts";
import { fieldsToSend } from "./fieldsToSend.ts";
import type { FormProps } from "./formProps.ts";
import { whyFailed } from "./writeFailed.ts";

type RenameContributorProps = Omit<FormProps, "today"> & { contributor: NamedContributor };

/**
 * The dialog that gives a stress contributor another name, filled in with the one it has. It
 * stays open until the server has saved it. Give it a new `key` for each opening that should
 * start afresh.
 */
export function RenameContributor({ contributor, open, onSend, onClose }: RenameContributorProps) {
  const [draft, setDraft] = useState(contributor.name);
  const [submitted, setSubmitted] = useState(false);
  const rename = useRenameStressContributor();
  const reachable = useReachable();
  const pending = rename.isPending;

  // Nothing typed is lost by going back. A reload gets the browser's own question.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && draft !== contributor.name) });

  const close = () => {
    if (!pending) {
      onClose();
    }
  };

  const submit = () => {
    // The button stays while the dialog fades out, when a press must not send anything.
    if (!open || pending) {
      return;
    }
    setSubmitted(true);
    const typed = draft.trim();
    if (!typed) {
      return;
    }
    const { name } = fieldsToSend({ name: typed }, { name: contributor.name }, rename.variables);
    if (name === undefined) {
      onClose();
      return;
    }
    onSend();
    rename.mutate({ id: contributor.id, name }, { onSuccess: onClose });
  };

  return (
    <Dialog
      // It shows over the whole page, so it makes way for the unreachable screen.
      open={open && reachable}
      onOpenChange={(next) => {
        if (!next) {
          close();
        }
      }}
      title="Rename contributor"
      onSubmit={submit}
      actions={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={pending}>
            Rename contributor
          </Button>
        </>
      }
    >
      <TextField
        label="Name"
        value={draft}
        onValueChange={setDraft}
        disabled={pending}
        error={submitted && !draft.trim() ? "Enter a name." : undefined}
      />
      {rename.error ? (
        <ErrorMessage>
          {whyFailed(
            rename.error,
            "The server didn't answer, so this change may already be saved. You can save it again.",
          )}
        </ErrorMessage>
      ) : null}
    </Dialog>
  );
}
