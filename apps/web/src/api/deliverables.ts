import {
  DeliverableDetailSchema,
  DeliverableWithStateSchema,
  type EditDeliverable,
  type NewDeliverable,
} from "@enzo/shared";
import {
  type QueryClient,
  queryOptions,
  useMutation,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import { z } from "zod";
import { goalQueries } from "./goals.ts";
import { getJson, sendJson } from "./http.ts";
import { snapshotQueries } from "./snapshots.ts";
import { taskQueries } from "./tasks.ts";

export const deliverableQueries = {
  all: () => ["deliverables"] as const,
  /** Every deliverable of every goal, by start date. */
  list: () =>
    queryOptions({
      queryKey: [...deliverableQueries.all(), "list"],
      queryFn: ({ signal }) =>
        getJson("/api/deliverables", z.array(DeliverableWithStateSchema), signal),
    }),
  /** One deliverable, with the changes to its due date. Its tasks are read with `taskQueries.deliverable`. */
  detail: (deliverableId: number) =>
    queryOptions({
      queryKey: [...deliverableQueries.all(), "detail", deliverableId],
      queryFn: ({ signal }) =>
        getJson(`/api/deliverables/${deliverableId}`, DeliverableDetailSchema, signal),
    }),
};

/**
 * Asks again for the goals and the deliverables, for after a write to either. A
 * goal's progress and pace follow its deliverables, and whether a deliverable is
 * due after its goal's target date follows the goal.
 */
export async function refreshGoalsAndDeliverables(queryClient: QueryClient): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: goalQueries.all() }),
    queryClient.invalidateQueries({ queryKey: deliverableQueries.all() }),
  ]);
}

/** Adds a deliverable. It stays pending until what the screen shows is up to date. */
export function useCreateDeliverable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: NewDeliverable) =>
      sendJson("/api/deliverables", DeliverableDetailSchema, { method: "POST", body: input }),
    onSettled: () => refreshGoalsAndDeliverables(queryClient),
  });
}

/** Changes the fields of a deliverable that it is given. It stays pending until what the screen shows is up to date. */
export function useEditDeliverable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...fields }: EditDeliverable & { id: number }) =>
      sendJson(`/api/deliverables/${id}`, DeliverableDetailSchema, {
        method: "PATCH",
        body: fields,
      }),
    onSettled: () => refreshGoalsAndDeliverables(queryClient),
  });
}

/** Marks the writes that finish or reopen a deliverable, so that the ones under way can be found. */
const finishOrReopenKey = [...deliverableQueries.all(), "finish-or-reopen"] as const;

function useFinishOrReopen(action: "finish" | "reopen") {
  const queryClient = useQueryClient();
  return useMutation({
    mutationKey: finishOrReopenKey,
    mutationFn: (id: number) =>
      sendJson(`/api/deliverables/${id}/${action}`, DeliverableDetailSchema, { method: "POST" }),
    // A snapshot that isn't frozen yet shows which deliverables were finished in its period.
    onSettled: () =>
      Promise.all([
        refreshGoalsAndDeliverables(queryClient),
        queryClient.invalidateQueries({ queryKey: snapshotQueries.all() }),
      ]),
  });
}

/** Finishes the deliverable with this id. It stays pending until what the screen shows is up to date. */
export function useFinishDeliverable() {
  return useFinishOrReopen("finish");
}

/** Reopens the deliverable with this id. It stays pending until what the screen shows is up to date. */
export function useReopenDeliverable() {
  return useFinishOrReopen("reopen");
}

/** The ids of the deliverables that are being finished or reopened now. Several can be at once. */
export function useDeliverablesBeingWritten(): unknown[] {
  return useMutationState({
    filters: { mutationKey: finishOrReopenKey, status: "pending" },
    select: (mutation) => mutation.state.variables,
  });
}

/**
 * Deletes the deliverable with this id. It asks again for the tasks too, since its own
 * then have none. It stays pending until all of that is up to date.
 */
export function useDeleteDeliverable() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: number) => sendJson(`/api/deliverables/${id}`, z.void(), { method: "DELETE" }),
    onSettled: () =>
      Promise.all([
        refreshGoalsAndDeliverables(queryClient),
        queryClient.invalidateQueries({ queryKey: taskQueries.all() }),
      ]),
  });
}
