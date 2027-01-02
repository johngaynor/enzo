import type { NamedContributor, StressRatingWithContributors } from "@enzo/shared";
import { Button, Dialog, ErrorMessage } from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { stressContributorQueries } from "../api/stressContributors.ts";
import { useEditStressRating } from "../api/stressRatings.ts";
import { timeOf } from "../days.ts";
import { type CheckInDraft, CheckInFields } from "./CheckInFields.tsx";
import { fieldsToSend } from "./fieldsToSend.ts";
import type { FormProps } from "./formProps.ts";
import { whyFailed } from "./writeFailed.ts";

type EditCheckInProps = Omit<FormProps, "today"> & { rating: StressRatingWithContributors };

/** What a save may send. Without the contributors to choose from, it has neither side. */
type CheckInForm = { level: number; note: string; adding?: number[]; relieving?: number[] };

/** The contributors on the list, and then those of the check-in that have left it. */
function choicesOf(
  list: NamedContributor[],
  { adding, relieving }: StressRatingWithContributors,
): NamedContributor[] {
  const left = [...adding, ...relieving].filter(({ id }) => !list.some((one) => one.id === id));
  return [...list, ...left];
}

/** The saved ids themselves when `ids` has the same ones, since `fieldsToSend` goes by that. */
function savedIfSame(ids: number[], saved: number[]): number[] {
  return ids.length === saved.length && ids.every((id) => saved.includes(id)) ? saved : ids;
}

/**
 * The dialog that edits a check-in, filled in with how it is. It stays open until the
 * server has saved it. Give it a new `key` for each opening that should start afresh.
 */
export function EditCheckIn({ rating, open, onSend, onClose }: EditCheckInProps) {
  const [saved] = useState(() => ({
    level: rating.level,
    note: rating.note ?? "",
    adding: rating.adding.map(({ id }) => id),
    relieving: rating.relieving.map(({ id }) => id),
  }));
  const [draft, setDraft] = useState<CheckInDraft>(saved);
  const edit = useEditStressRating();
  const reachable = useReachable();
  // Without them the dialog still saves a level and a note, so a failed read shows nowhere.
  const { data: list } = useQuery(stressContributorQueries.list());
  const choices = list && choicesOf(list, rating);
  const pending = edit.isPending;
  const unsaved =
    draft.level !== saved.level ||
    draft.note !== saved.note ||
    savedIfSame(draft.adding, saved.adding) !== saved.adding ||
    savedIfSame(draft.relieving, saved.relieving) !== saved.relieving;

  // Nothing entered is lost by going back. A reload gets the browser's own question.
  useBlocker({ shouldBlockFn: () => true, disabled: !(open && unsaved) });

  const close = () => {
    if (!pending) {
      onClose();
    }
  };

  const submit = () => {
    const { level, note } = draft;
    // The button stays while the dialog fades out, when a press must not send anything.
    if (!open || pending || level === null) {
      return;
    }
    const form: CheckInForm = { level, note: note.trim() };
    if (choices) {
      // One that left the list since it was pressed no longer shows, and the server would refuse it.
      const shown = (ids: number[]) => ids.filter((id) => choices.some((one) => one.id === id));
      form.adding = savedIfSame(shown(draft.adding), saved.adding);
      form.relieving = savedIfSame(shown(draft.relieving), saved.relieving);
    }
    const fields = fieldsToSend(form, saved, edit.variables);
    if (Object.keys(fields).length === 0) {
      onClose();
      return;
    }
    onSend();
    edit.mutate({ id: rating.id, ...fields }, { onSuccess: onClose });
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
      title="Edit check-in"
      onSubmit={submit}
      actions={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" disabled={pending}>
            Save check-in
          </Button>
        </>
      }
    >
      <CheckInFields
        levelLabel={`Stress at ${timeOf(new Date(rating.ratedAt))}, from 1 (lowest) to 5 (highest)`}
        draft={draft}
        onChange={(part) => setDraft((now) => ({ ...now, ...part }))}
        contributors={choices ?? []}
        disabled={pending}
      />
      {edit.error ? (
        <ErrorMessage>
          {whyFailed(
            edit.error,
            "The server didn't answer, so this change may already be saved. You can save it again.",
          )}
        </ErrorMessage>
      ) : null}
    </Dialog>
  );
}
