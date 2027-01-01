import {
  type Day,
  type DeliverableState,
  type DeliverableWithState,
  dayOf,
  type GoalPace,
  type GoalWithStatus,
} from "@enzo/shared";
import {
  Ban,
  Button,
  Card,
  CardBody,
  CardGrid,
  CardNote,
  Checkbox,
  Confirmation,
  EmptyState,
  ErrorMessage,
  List,
  ListRow,
  Menu,
  PageHeader,
  Pencil,
  Plus,
  ProgressBar,
  StatusLabel,
  useToast,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useReachable } from "../api/connection.ts";
import {
  deliverableQueries,
  useCreateDeliverable,
  useDeleteDeliverable,
  useDeliverablesBeingWritten,
  useEditDeliverable,
  useFinishDeliverable,
  useReopenDeliverable,
} from "../api/deliverables.ts";
import {
  goalQueries,
  useCreateGoal,
  useDeleteGoal,
  useDropGoal,
  useEditGoal,
} from "../api/goals.ts";
import { UnreachableError } from "../api/http.ts";
import { dayRange, quarterOf, shortDay } from "../days.ts";
import { DeliverableDialog } from "./DeliverableDialog.tsx";
import { GoalDialog } from "./GoalDialog.tsx";

const route = getRouteApi("/goals/");

const paces = { on_pace: "on-pace", off_pace: "off-pace" } as const satisfies Record<
  GoalPace,
  string
>;

const states = {
  upcoming: "upcoming",
  in_progress: "in-progress",
  overdue: "overdue",
  finished: "finished",
} as const satisfies Record<DeliverableState, string>;

/** The goals that are over, in the order their groups show. */
const groups = [
  { status: "achieved", title: "Achieved" },
  { status: "missed", title: "Missed" },
  { status: "dropped", title: "Dropped" },
] as const;

function GoalLink({ goal }: { goal: GoalWithStatus }) {
  return (
    <Link to="/goals/$goalId" params={{ goalId: goal.id }}>
      {goal.title}
    </Link>
  );
}

type DeliverableRowProps = {
  deliverable: DeliverableWithState;
  today: Day;
  /** Whether it is being finished or reopened now. */
  busy: boolean;
  /** Called with whether John wants it finished. */
  onFinishedChange: (finished: boolean) => void;
  onEdit: () => void;
  onDelete: () => void;
};

function DeliverableRow({
  deliverable,
  today,
  busy,
  onFinishedChange,
  onEdit,
  onDelete,
}: DeliverableRowProps) {
  const { id, title, startDate, dueDate, finishedOn, state, dueAfterGoalTarget } = deliverable;
  const dates = dayRange(startDate, dueDate, today);
  return (
    <ListRow
      before={
        // It shows what the server last said, so it changes only once the lists are read again.
        <Checkbox
          label={title}
          checked={state === "finished"}
          disabled={busy}
          onCheckedChange={onFinishedChange}
        />
      }
      title={
        <Link to="/deliverables/$deliverableId" params={{ deliverableId: id }}>
          {title}
        </Link>
      }
      detail={dueAfterGoalTarget ? `${dates} · Due after the goal's target date` : dates}
      finished={state === "finished"}
      after={
        <>
          <StatusLabel
            status={states[state]}
            detail={finishedOn ? shortDay(finishedOn, today) : undefined}
          />
          <Menu
            label={`Open the menu for ${title}`}
            items={[
              { label: "Edit deliverable", icon: <Pencil />, onSelect: onEdit },
              { label: "Delete deliverable", destructive: true, onSelect: onDelete },
            ]}
          />
        </>
      }
    />
  );
}

type GoalMenuProps = {
  goal: GoalWithStatus;
  onEdit: () => void;
  /** Left out for a goal that is over, which is in the records already. */
  onDrop?: () => void;
  onDelete: () => void;
};

function GoalMenu({ goal, onEdit, onDrop, onDelete }: GoalMenuProps) {
  return (
    <Menu
      label={`Open the menu for ${goal.title}`}
      items={[
        { label: "Edit goal", icon: <Pencil />, onSelect: onEdit },
        ...(onDrop ? [{ label: "Drop goal", icon: <Ban />, onSelect: onDrop }] : []),
        { label: "Delete goal", destructive: true, onSelect: onDelete },
      ]}
    />
  );
}

/** What a delete of this goal takes with it, and what stays. */
function whatGoes({ title, progress: { total } }: GoalWithStatus): string {
  if (total === 0) {
    return `${title} will be deleted.`;
  }
  return total === 1
    ? `${title} and its 1 deliverable will be deleted. Its tasks stay as standalone tasks.`
    : `${title} and its ${total} deliverables will be deleted. Their tasks stay as standalone tasks.`;
}

type ActiveGoalProps = GoalMenuProps & {
  /** The goal's own, in the order the API gives. */
  deliverables: DeliverableWithState[];
  today: Day;
  /** Whether this deliverable is being finished or reopened now. */
  isBusy: (deliverable: DeliverableWithState) => boolean;
  onFinishedChange: (deliverable: DeliverableWithState, finished: boolean) => void;
  onAddDeliverable: () => void;
  onEditDeliverable: (deliverable: DeliverableWithState) => void;
  onDeleteDeliverable: (deliverable: DeliverableWithState) => void;
};

function ActiveGoal({
  deliverables,
  today,
  isBusy,
  onFinishedChange,
  onAddDeliverable,
  onEditDeliverable,
  onDeleteDeliverable,
  ...menu
}: ActiveGoalProps) {
  const { goal } = menu;
  const { why, progress, pace } = goal;
  return (
    <Card
      title={<GoalLink goal={goal} />}
      caption={`by ${shortDay(goal.targetDate, today)}`}
      status={pace && <StatusLabel status={paces[pace]} />}
      actions={<GoalMenu {...menu} />}
      footer={
        <Button variant="ghost" onClick={onAddDeliverable}>
          <Plus />
          Add deliverable
        </Button>
      }
    >
      <CardBody>
        {why ? <CardNote>{why}</CardNote> : null}
        <ProgressBar
          done={progress.finished}
          total={progress.total}
          label="Deliverables finished"
        />
      </CardBody>
      {deliverables.length > 0 ? (
        <List>
          {deliverables.map((deliverable) => (
            <DeliverableRow
              key={deliverable.id}
              deliverable={deliverable}
              today={today}
              busy={isBusy(deliverable)}
              onFinishedChange={(finished) => onFinishedChange(deliverable, finished)}
              onEdit={() => onEditDeliverable(deliverable)}
              onDelete={() => onDeleteDeliverable(deliverable)}
            />
          ))}
        </List>
      ) : null}
    </Card>
  );
}

/** Why a write failed: the server's own sentence, or `unanswered` when no answer came. */
function whyFailed(error: Error, unanswered: string): string {
  // This is read once the server is back. What was sent may have reached it, and only its answer been lost.
  return error instanceof UnreachableError ? unanswered : error.message;
}

/**
 * The fields of a form to send: only those that were changed, since the list may be
 * older than what the server has. What the last try sent goes too, as it may have
 * been saved.
 */
function fieldsToSend<Fields extends object>(
  form: Fields,
  saved: NoInfer<Fields>,
  lastSent: object = {},
): Partial<Fields> {
  const names = (Object.keys(form) as (keyof Fields)[]).filter(
    (name) => name in lastSent || form[name] !== saved[name],
  );
  return Object.fromEntries(names.map((name) => [name, form[name]])) as Partial<Fields>;
}

type FormProps = {
  open: boolean;
  today: Day;
  /** Called as each save is sent. */
  onSend: () => void;
  onClose: () => void;
};

/** The dialog that adds a goal. It stays open until the server has saved it. */
function AddGoal({ open, today, onSend, onClose }: FormProps) {
  const create = useCreateGoal();
  return (
    <GoalDialog
      open={open}
      title="Add goal"
      submitLabel="Add goal"
      today={today}
      pending={create.isPending}
      error={
        create.error
          ? whyFailed(
              create.error,
              "The server didn't answer, so this goal may already be saved. Check the list before you add it again.",
            )
          : undefined
      }
      onSave={(goal) => {
        onSend();
        create.mutate(goal, { onSuccess: onClose });
      }}
      onClose={onClose}
    />
  );
}

type AddDeliverableProps = FormProps & {
  /** The goal that is picked at first. */
  goalId: number;
  /** The goals to pick from. */
  goals: GoalWithStatus[];
};

/** The dialog that adds a deliverable. It stays open until the server has saved it. */
function AddDeliverable({ open, today, onSend, onClose, goalId, goals }: AddDeliverableProps) {
  const create = useCreateDeliverable();
  return (
    <DeliverableDialog
      open={open}
      title="Add deliverable"
      submitLabel="Add deliverable"
      start={{ goalId }}
      goals={goals}
      today={today}
      pending={create.isPending}
      error={
        create.error
          ? whyFailed(
              create.error,
              "The server didn't answer, so this deliverable may already be saved. Check the list before you add it again.",
            )
          : undefined
      }
      onSave={(deliverable) => {
        onSend();
        create.mutate(deliverable, { onSuccess: onClose });
      }}
      onClose={onClose}
    />
  );
}

/** The dialog that edits a goal, filled in with how it is. It stays open until the server has saved it. */
function EditGoal({ goal, open, today, onSend, onClose }: FormProps & { goal: GoalWithStatus }) {
  const edit = useEditGoal();
  return (
    <GoalDialog
      open={open}
      title="Edit goal"
      submitLabel="Save goal"
      start={goal}
      today={today}
      pending={edit.isPending}
      error={
        edit.error
          ? whyFailed(
              edit.error,
              "The server didn't answer, so this change may already be saved. You can save it again.",
            )
          : undefined
      }
      onSave={(form) => {
        onSend();
        const saved = { ...goal, why: goal.why || null };
        edit.mutate(
          { id: goal.id, ...fieldsToSend(form, saved, edit.variables) },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    />
  );
}

type EditDeliverableProps = FormProps & {
  deliverable: DeliverableWithState;
  /** The goals to pick from. */
  goals: GoalWithStatus[];
};

/** The dialog that edits a deliverable, filled in with how it is. It stays open until the server has saved it. */
function EditDeliverable({
  deliverable,
  goals,
  open,
  today,
  onSend,
  onClose,
}: EditDeliverableProps) {
  const edit = useEditDeliverable();
  return (
    <DeliverableDialog
      open={open}
      title="Edit deliverable"
      submitLabel="Save deliverable"
      start={deliverable}
      goals={goals}
      today={today}
      pending={edit.isPending}
      error={
        edit.error
          ? whyFailed(
              edit.error,
              "The server didn't answer, so this change may already be saved. You can save it again.",
            )
          : undefined
      }
      onSave={(form) => {
        onSend();
        const saved = { ...deliverable, notes: deliverable.notes || null };
        edit.mutate(
          { id: deliverable.id, ...fieldsToSend(form, saved, edit.variables) },
          { onSuccess: onClose },
        );
      }}
      onClose={onClose}
    />
  );
}

/** A dialog about one goal. The goal is kept as it was picked, since its card may go meanwhile. */
type Picked = { goal?: GoalWithStatus; open: boolean };

/** The same for one deliverable, whose row may go. */
type PickedDeliverable = { deliverable?: DeliverableWithState; open: boolean };

/** Every goal: the active ones as cards, then the ones that are over, in a card for each status. */
export function GoalsScreen() {
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const { data: deliverables } = useSuspenseQuery(deliverableQueries.list());
  const now = route.useRouteContext({ select: (context) => context.now })();
  const today = dayOf(now);
  const active = goals.filter((goal) => goal.status === "active");
  // `opening` counts the times the dialog was opened, so that each starts empty.
  const [adding, setAdding] = useState({ open: false, opening: 0 });
  // The same for a deliverable, with the goal it was opened from. There is none before the first time.
  const [addingTo, setAddingTo] = useState<{ open: boolean; opening: number; goalId?: number }>({
    open: false,
    opening: 0,
  });
  const [editing, setEditing] = useState<Picked & { opening: number }>({ open: false, opening: 0 });
  const [dropping, setDropping] = useState<Picked>({ open: false });
  const [deleting, setDeleting] = useState<Picked>({ open: false });
  const [editingDeliverable, setEditingDeliverable] = useState<
    PickedDeliverable & { opening: number }
  >({ open: false, opening: 0 });
  const [deletingDeliverable, setDeletingDeliverable] = useState<PickedDeliverable>({
    open: false,
  });
  const reachable = useReachable();
  const drop = useDropGoal();
  const remove = useDeleteGoal();
  const removeDeliverable = useDeleteDeliverable();
  const finish = useFinishDeliverable();
  const reopen = useReopenDeliverable();
  const beingWritten = useDeliverablesBeingWritten();
  const showToast = useToast();
  // Why each drop, delete, finish or reopen since the last write failed. Several can wait, and each may
  // be refused. They aren't read from the mutation, which knows only its last write.
  const [failures, setFailures] = useState<string[]>([]);
  const clearFailures = () => setFailures([]);

  /** Shows why a write failed that no dialog is open for any more. */
  const showFailure = (write: Promise<unknown>, unanswered: string) => {
    clearFailures();
    write.catch((error: Error) => {
      const line = whyFailed(error, unanswered);
      setFailures((lines) => (lines.includes(line) ? lines : [...lines, line]));
    });
  };

  const dropGoal = (goal: GoalWithStatus) =>
    showFailure(
      drop.mutateAsync(goal.id),
      "The server didn't answer, so the goal may already be dropped. Check the list before you drop it again.",
    );

  const deleteGoal = (goal: GoalWithStatus) =>
    showFailure(
      remove.mutateAsync(goal.id),
      "The server didn't answer, so the goal may already be deleted. Check the list before you delete it again.",
    );

  const deleteDeliverable = (deliverable: DeliverableWithState) =>
    showFailure(
      removeDeliverable.mutateAsync(deliverable.id),
      "The server didn't answer, so the deliverable may already be deleted. Check the list before you delete it again.",
    );

  const reopenDeliverable = (deliverable: DeliverableWithState) =>
    showFailure(
      reopen.mutateAsync(deliverable.id),
      "The server didn't answer, so the deliverable may already be reopened. Check the list before you reopen it again.",
    );

  const finishDeliverable = (deliverable: DeliverableWithState) =>
    showFailure(
      finish.mutateAsync(deliverable.id).then(() =>
        // Its goal may be achieved now, which takes the box to untick off the screen.
        showToast({
          text: `${deliverable.title} finished.`,
          action: { label: "Reopen deliverable", onSelect: () => reopenDeliverable(deliverable) },
        }),
      ),
      "The server didn't answer, so the deliverable may already be finished. Check the list before you finish it again.",
    );

  const editGoal = (goal: GoalWithStatus) =>
    setEditing(({ opening }) => ({ goal, open: true, opening: opening + 1 }));

  return (
    <>
      <PageHeader
        title="Goals"
        eyebrow={quarterOf(now)}
        actions={
          <Button
            variant="primary"
            onClick={() => setAdding(({ opening }) => ({ open: true, opening: opening + 1 }))}
          >
            <Plus />
            Add goal
          </Button>
        }
      />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      <AddGoal
        key={`goal-${adding.opening}`}
        open={adding.open}
        onSend={clearFailures}
        onClose={() => setAdding(({ opening }) => ({ open: false, opening }))}
        today={today}
      />
      {addingTo.goalId === undefined ? null : (
        <AddDeliverable
          key={`deliverable-${addingTo.opening}`}
          open={addingTo.open}
          onSend={clearFailures}
          onClose={() => setAddingTo((last) => ({ ...last, open: false }))}
          goalId={addingTo.goalId}
          goals={active}
          today={today}
        />
      )}
      {editing.goal ? (
        <EditGoal
          key={`edit ${editing.opening}`}
          goal={editing.goal}
          open={editing.open}
          onSend={clearFailures}
          onClose={() => setEditing((now) => ({ ...now, open: false }))}
          today={today}
        />
      ) : null}
      {dropping.goal ? (
        <Confirmation
          // It shows over the whole page, so it makes way for the unreachable screen.
          open={dropping.open && reachable}
          onOpenChange={(open) => setDropping((now) => ({ ...now, open }))}
          title="Drop this goal?"
          confirmLabel="Drop goal"
          destructive={false}
          onConfirm={() => dropping.goal && dropGoal(dropping.goal)}
        >
          {`${dropping.goal.title} leaves the active list and stays in the records as dropped.`}
        </Confirmation>
      ) : null}
      {editingDeliverable.deliverable ? (
        <EditDeliverable
          key={`edit deliverable ${editingDeliverable.opening}`}
          deliverable={editingDeliverable.deliverable}
          open={editingDeliverable.open}
          onSend={clearFailures}
          onClose={() => setEditingDeliverable((now) => ({ ...now, open: false }))}
          goals={active}
          today={today}
        />
      ) : null}
      {deletingDeliverable.deliverable ? (
        <Confirmation
          open={deletingDeliverable.open && reachable}
          onOpenChange={(open) => setDeletingDeliverable((now) => ({ ...now, open }))}
          title="Delete this deliverable?"
          confirmLabel="Delete deliverable"
          onConfirm={() =>
            deletingDeliverable.deliverable && deleteDeliverable(deletingDeliverable.deliverable)
          }
        >
          {`${deletingDeliverable.deliverable.title} will be deleted. Its tasks stay as standalone tasks.`}
        </Confirmation>
      ) : null}
      {deleting.goal ? (
        <Confirmation
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((now) => ({ ...now, open }))}
          title="Delete this goal?"
          confirmLabel="Delete goal"
          onConfirm={() => deleting.goal && deleteGoal(deleting.goal)}
          alternative={
            deleting.goal.status === "active"
              ? { label: "Drop goal", onSelect: () => deleting.goal && dropGoal(deleting.goal) }
              : undefined
          }
        >
          <p>{whatGoes(deleting.goal)}</p>
          {deleting.goal.status === "active" ? (
            <p>To keep the goal in the records, drop it instead.</p>
          ) : null}
        </Confirmation>
      ) : null}
      {active.length > 0 ? (
        <CardGrid>
          {active.map((goal) => (
            <ActiveGoal
              key={goal.id}
              goal={goal}
              deliverables={deliverables.filter(({ goalId }) => goalId === goal.id)}
              today={today}
              isBusy={({ id }) => beingWritten.includes(id)}
              onFinishedChange={(deliverable, finished) =>
                (finished ? finishDeliverable : reopenDeliverable)(deliverable)
              }
              onAddDeliverable={() =>
                setAddingTo(({ opening }) => ({
                  open: true,
                  opening: opening + 1,
                  goalId: goal.id,
                }))
              }
              onEditDeliverable={(deliverable) =>
                setEditingDeliverable(({ opening }) => ({
                  deliverable,
                  open: true,
                  opening: opening + 1,
                }))
              }
              onDeleteDeliverable={(deliverable) =>
                setDeletingDeliverable({ deliverable, open: true })
              }
              onEdit={() => editGoal(goal)}
              onDrop={() => setDropping({ goal, open: true })}
              onDelete={() => setDeleting({ goal, open: true })}
            />
          ))}
        </CardGrid>
      ) : (
        <Card>
          <EmptyState>No active goals.</EmptyState>
        </Card>
      )}
      {groups.map(({ status, title }) => {
        const ended = goals.filter((goal) => goal.status === status);
        return ended.length > 0 ? (
          <Card key={status} title={title}>
            <List>
              {ended.map((goal) => (
                <ListRow
                  key={goal.id}
                  title={<GoalLink goal={goal} />}
                  detail={`by ${shortDay(goal.targetDate, today)} · ${goal.progress.finished} of ${goal.progress.total}`}
                  after={
                    <>
                      <StatusLabel status={status} />
                      <GoalMenu
                        goal={goal}
                        onEdit={() => editGoal(goal)}
                        onDelete={() => setDeleting({ goal, open: true })}
                      />
                    </>
                  }
                />
              ))}
            </List>
          </Card>
        ) : null;
      })}
    </>
  );
}
