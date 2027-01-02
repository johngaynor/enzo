import type { NamedContributor } from "@enzo/shared";
import { Confirmation } from "@enzo/ui";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { UnreachableError } from "../api/http.ts";
import { useRemoveStressContributor } from "../api/stressContributors.ts";
import { RenameContributor } from "./RenameContributor.tsx";
import { failureLine } from "./writeFailed.ts";

export type ContributorActionsOptions = {
  /** Whether Mentals is on. */
  isOn: boolean;
  /** Whether the list is on the screen. */
  isShown: boolean;
};

/** Why a contributor wasn't removed, or may not have been. */
function removingFailed(
  error: Error,
  name: string,
  { isOn, isShown }: ContributorActionsOptions,
): string {
  if (isShown || !(error instanceof UnreachableError)) {
    return failureLine(error, `removed ${name}`, `${name} couldn't be removed`);
  }
  const unanswered = `The server didn't answer when you removed ${name}`;
  // With Mentals on, the list is hidden since it can't be read, and nothing else shows the name.
  return isOn
    ? `${unanswered}, so it may already be removed.`
    : `${unanswered}. Turn Mentals on to see whether it was saved.`;
}

/**
 * A dialog about one contributor, which is kept as it was picked, since its row may go
 * meanwhile.
 */
type Picked = { contributor?: NamedContributor; open: boolean };

/**
 * All that John does with a stress contributor that is there: the dialog that renames it, the
 * question before it is removed, and why a removal failed. The screen renders `dialogs` once,
 * outside its cards, since a row may go while one is open.
 */
export function useContributorActions(options: ContributorActionsOptions) {
  // `opening` counts the times the dialog was opened, so that each starts afresh.
  const [renaming, setRenaming] = useState<Picked & { opening: number }>({
    open: false,
    opening: 0,
  });
  const [removing, setRemoving] = useState<Picked>({ open: false });
  // Several removals can wait, and each may be refused. The mutation knows only its last one.
  const [failed, setFailed] = useState<{ error: Error; name: string }[]>([]);
  const remove = useRemoveStressContributor();
  const reachable = useReachable();
  const clearFailures = () => setFailed([]);

  const removeContributor = (contributor: NamedContributor) => {
    clearFailures();
    remove
      .mutateAsync(contributor)
      .catch((error: Error) =>
        setFailed((others) => [...others, { error, name: contributor.name }]),
      );
  };

  const dialogs = (
    <>
      {renaming.contributor ? (
        <RenameContributor
          key={`rename ${renaming.opening}`}
          contributor={renaming.contributor}
          open={renaming.open}
          onSend={clearFailures}
          onClose={() => setRenaming((last) => ({ ...last, open: false }))}
        />
      ) : null}
      {removing.contributor ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={removing.open && reachable}
          onOpenChange={(open) => setRemoving((last) => ({ ...last, open }))}
          title="Remove this contributor?"
          confirmLabel="Remove contributor"
          onConfirm={() => removing.contributor && removeContributor(removing.contributor)}
        >
          {`${removing.contributor.name} will leave the list. Check-ins that used it keep it.`}
        </Confirmation>
      ) : null}
    </>
  );

  // A removal that was confirmed twice can fail twice, and says so once.
  const failures = new Set(failed.map(({ error, name }) => removingFailed(error, name, options)));

  return {
    /** Opens the dialog that renames this contributor. */
    rename: (contributor: NamedContributor) =>
      setRenaming(({ opening }) => ({ contributor, open: true, opening: opening + 1 })),
    askToRemove: (contributor: NamedContributor) => setRemoving({ contributor, open: true }),
    /** Why each removal since the last write failed, until the next removal or `clearFailures`. */
    failures: [...failures],
    /** Drops `failures`. A removal that is on its way goes on, and can still fail. */
    clearFailures,
    dialogs,
  };
}
