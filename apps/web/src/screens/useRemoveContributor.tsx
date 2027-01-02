import type { NamedContributor } from "@enzo/shared";
import { Confirmation } from "@enzo/ui";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import { UnreachableError } from "../api/http.ts";
import { useRemoveStressContributor } from "../api/stressContributors.ts";
import { failureLine } from "./writeFailed.ts";

export type RemoveContributorOptions = {
  /** Whether Mentals is on. */
  isOn: boolean;
  /** Whether the list is on the screen. */
  isShown: boolean;
};

/** Why a contributor wasn't removed, or may not have been. */
function removingFailed(
  error: Error,
  name: string,
  { isOn, isShown }: RemoveContributorOptions,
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
 * Removes stress contributors, one at a time: the question before one goes, and why the last
 * one wasn't removed. The screen renders `dialog` outside its cards, since the row may go
 * while it is open.
 */
export function useRemoveContributor(options: RemoveContributorOptions) {
  const remove = useRemoveStressContributor();
  const reachable = useReachable();
  // The contributor is kept as it was picked, so that the question still names it as it closes.
  const [asking, setAsking] = useState<{ contributor?: NamedContributor; open: boolean }>({
    open: false,
  });
  const { contributor, open } = asking;

  return {
    askToRemove: (picked: NamedContributor) => setAsking({ contributor: picked, open: true }),
    /** Whether a removal is on its way, or the list is being read again after it. */
    isRemoving: remove.isPending,
    /** Why the last one wasn't removed, until the next removal or `clearFailure`. */
    failure: remove.isError
      ? removingFailed(remove.error, remove.variables.name, options)
      : undefined,
    /** Drops `failure`. A removal that is on its way goes on, and can still fail. */
    clearFailure: () => {
      if (remove.isError) {
        remove.reset();
      }
    },
    dialog: contributor ? (
      <Confirmation
        // It shows over the whole page, so it makes way for the unreachable screen.
        open={open && reachable}
        onOpenChange={(next) => setAsking((last) => ({ ...last, open: next }))}
        title="Remove this contributor?"
        confirmLabel="Remove contributor"
        onConfirm={() => remove.mutate(contributor)}
      >
        {`${contributor.name} will leave the list. Check-ins that used it keep it.`}
      </Confirmation>
    ) : null,
  };
}
