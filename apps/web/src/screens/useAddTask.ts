import type { TaskWithHistory } from "@enzo/shared";
import { useIsMutating } from "@tanstack/react-query";
import { useBlocker } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { UnreachableError } from "../api/http.ts";
import { type TaskToAdd, taskQueries, useCreateTask } from "../api/tasks.ts";

/** Why the task with this title wasn't added, or may not have been, as one sentence or two. */
function addingFailed(error: Error, title: string): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  // It names the task, since the field may hold another title by then.
  return error instanceof UnreachableError
    ? `The server didn't answer, so "${title}" may already be saved. Check the list before you add it again.`
    : error.message;
}

export type AddTaskOptions = {
  /** The tasks of the list that the added one will be in, as the screen has them. */
  tasks: TaskWithHistory[];
  /** What the task is added with besides its title. It is asked for as each one is sent. */
  newTask: () => Omit<TaskToAdd, "title">;
  /** Called as each task is sent. */
  onSend?: () => void;
};

/**
 * Adds tasks to a list by their titles, for a `QuickAdd`: what is typed, why the
 * last one wasn't added, and the one that the list doesn't have yet, to show as a
 * row of its own. Leaving the screen waits until that one is saved.
 */
export function useAddTask({ tasks, newTask, onSend }: AddTaskOptions) {
  const create = useCreateTask();
  const [draft, setDraft] = useState("");
  const [submittedBlank, setSubmittedBlank] = useState(false);
  // A saved task may not be in the list yet: the last task write to wait reads it.
  const writing = useIsMutating({ mutationKey: taskQueries.all() }) > 0;
  const answered = create.data;
  // The added task that the list has had. A move may take it off again, and it gets no row then.
  const [listed, setListed] = useState<TaskWithHistory>();
  const isListed = tasks.some(({ id }) => id === answered?.id);
  if (isListed && listed !== answered) {
    setListed(answered);
  }
  const unread = writing && !isListed && listed !== answered ? answered : undefined;

  // Leaving waits for the answer, and is called off when the save failed. The
  // title and why it wasn't added would otherwise be gone with the screen.
  const failed = useRef(Promise.resolve(false));
  useBlocker({ shouldBlockFn: () => failed.current, disabled: !create.isPending });

  const add = () => {
    const title = draft.trim();
    setSubmittedBlank(!title);
    if (!title) {
      // An earlier refusal was about another title.
      create.reset();
      return;
    }
    setDraft("");
    onSend?.();
    const saved = create.mutateAsync(
      { title, ...newTask() },
      // The title comes back, unless something new was typed meanwhile.
      { onError: () => setDraft((since) => (since.trim() ? since : title)) },
    );
    failed.current = saved.then(
      () => false,
      () => true,
    );
  };

  let error: string | undefined;
  if (submittedBlank && !draft.trim()) {
    error = "Enter a title.";
  } else if (create.isError) {
    error = addingFailed(create.error, create.variables.title);
  }

  return {
    draft,
    setDraft,
    add,
    error,
    saving: create.isPending,
    /** The task being saved, or saved and not yet read. */
    added: create.isPending ? create.variables : unread,
  };
}
