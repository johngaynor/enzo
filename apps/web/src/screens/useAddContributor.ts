import { useBlocker } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { useAddStressContributor } from "../api/stressContributors.ts";
import { addingFailed } from "./writeFailed.ts";

export type AddContributorOptions = {
  /** Whether the field is on the screen. While it is hidden, so is why a name wasn't added. */
  isShown: boolean;
};

/**
 * Adds stress contributors by their names, for a `QuickAdd`: what is typed, why the
 * last one wasn't added, and the one that is being saved, to show as a row of its own.
 * Leaving the screen waits until that one is saved, while the field is shown.
 */
export function useAddContributor({ isShown }: AddContributorOptions) {
  const create = useAddStressContributor();
  const [draft, setDraft] = useState("");
  const [submittedBlank, setSubmittedBlank] = useState(false);

  // Leaving waits for the answer, and is called off when the save failed. The
  // name and why it wasn't added would otherwise be gone with the screen.
  const failed = useRef(Promise.resolve(false));
  useBlocker({ shouldBlockFn: () => failed.current, disabled: !create.isPending || !isShown });

  const add = () => {
    const name = draft.trim();
    setSubmittedBlank(!name);
    if (!name) {
      // An earlier refusal was about another name.
      create.reset();
      return;
    }
    setDraft("");
    const saved = create.mutateAsync(
      { name },
      // The name comes back, unless something new was typed meanwhile.
      { onError: () => setDraft((since) => (since.trim() ? since : name)) },
    );
    failed.current = saved.then(
      () => false,
      () => true,
    );
  };

  let error: string | undefined;
  if (submittedBlank && !draft.trim()) {
    error = "Enter a name.";
  } else if (create.isError) {
    error = addingFailed(create.error, create.variables.name);
  }

  return {
    draft,
    setDraft,
    add,
    error,
    /** The name being saved. */
    adding: create.isPending ? create.variables.name : undefined,
  };
}
