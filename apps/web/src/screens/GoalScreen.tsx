import { dayOf } from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  ChevronRight,
  Columns,
  DateChangeRow,
  DetailList,
  EmptyState,
  ErrorMessage,
  LabelledText,
  List,
  PageHeader,
  Pencil,
  Plus,
  ProgressBar,
  StatusLabel,
  Trash2,
} from "@enzo/ui";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { goalQueries } from "../api/goals.ts";
import { momentWithYear, shortDay, slipBetween, weekdayDay } from "../days.ts";
import { DeliverableRow } from "./DeliverableRow.tsx";
import { paces } from "./statuses.ts";
import { useDeliverableActions } from "./useDeliverableActions.tsx";
import { useGoalActions } from "./useGoalActions.tsx";
import { useWriteFailures } from "./useWriteFailures.ts";

const route = getRouteApi("/goals/$goalId");

/** One goal, to edit, drop or delete: its deliverables, to add to and change, and beside them what it is, how it stands and how its target date has moved. */
export function GoalScreen() {
  const { goalId } = route.useParams();
  const navigate = route.useNavigate();
  const { data: goal } = useSuspenseQuery(goalQueries.detail(goalId));
  const { data: goals } = useQuery(goalQueries.list());
  const today = dayOf(route.useRouteContext({ select: (context) => context.now })());
  const { title, why, targetDate, status, progress, pace, deliverables, dateChanges } = goal;
  const { failures, clearFailures, showFailure } = useWriteFailures();
  const { addTo, boxOf, menuOf, dialogs } = useDeliverableActions({
    today,
    // This goal is there when it is over too, so that a dialog can show its name.
    goals: goals?.filter((other) => other.status === "active" || other.id === goalId) ?? [goal],
    clearFailures,
    showFailure,
  });
  const {
    edit,
    askToDrop,
    askToDelete,
    deleting,
    dialogs: goalDialogs,
  } = useGoalActions({
    today,
    unanswered: {
      drop: "The server didn't answer, so the goal may already be dropped. Check its status before you drop it again.",
      // Had it been deleted, the not found screen would show in place of this one.
      delete:
        "The server didn't answer when you deleted the goal. It is still here, so you can delete it again.",
    },
    // What is typed in a dialog about one of its deliverables has nowhere to go any more.
    onDeleted: () => navigate({ to: "/goals", replace: true, ignoreBlocker: true }),
    clearFailures,
    showFailure,
  });

  const about = (
    <Card
      title="About"
      status={
        <>
          <StatusLabel status={status} />
          {status === "active" && pace ? <StatusLabel status={paces[pace]} /> : null}
        </>
      }
    >
      <CardBody>
        <ProgressBar
          done={progress.finished}
          total={progress.total}
          label="Deliverables finished"
        />
        <DetailList details={[{ label: "Target date", value: weekdayDay(targetDate, today) }]} />
        {why ? <LabelledText label="Why">{why}</LabelledText> : null}
      </CardBody>
    </Card>
  );

  const moves = (
    <Card title="Date changes">
      {dateChanges.length > 0 ? (
        <List>
          {dateChanges.map(({ id, oldDate, newDate, changedAt }) => (
            <DateChangeRow
              key={id}
              text={`Target date moved from ${shortDay(oldDate, today)} to ${shortDay(newDate, today)}.`}
              slip={slipBetween(oldDate, newDate)}
              time={`Changed ${momentWithYear(new Date(changedAt))}`}
            />
          ))}
        </List>
      ) : (
        <EmptyState>The target date has not moved.</EmptyState>
      )}
    </Card>
  );

  return (
    <>
      <PageHeader
        title={title}
        eyebrow={
          <>
            <Link to="/goals">Goals</Link>
            <ChevronRight />
            Goal
          </>
        }
        // A second delete would take the place of the first, which then wouldn't open Goals.
        actions={
          <>
            {status === "active" ? (
              <Button variant="primary" disabled={deleting} onClick={() => addTo(goalId)}>
                <Plus />
                Add deliverable
              </Button>
            ) : null}
            <Button disabled={deleting} onClick={() => edit(goal)}>
              <Pencil />
              Edit goal
            </Button>
            {status === "active" ? (
              <Button variant="outline" disabled={deleting} onClick={() => askToDrop(goal)}>
                Drop goal
              </Button>
            ) : null}
            <Button variant="destructive" disabled={deleting} onClick={() => askToDelete(goal)}>
              <Trash2 />
              Delete goal
            </Button>
          </>
        }
      />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      {goalDialogs}
      {dialogs}
      <Columns
        keepSide
        side={
          <>
            {about}
            {moves}
          </>
        }
      >
        {deliverables.length > 0 ? (
          <Card title="Deliverables" caption={`${progress.finished} of ${progress.total} finished`}>
            <List>
              {deliverables.map((deliverable) => (
                <DeliverableRow
                  key={deliverable.id}
                  deliverable={deliverable}
                  today={today}
                  before={boxOf(deliverable)}
                  menu={menuOf(deliverable)}
                />
              ))}
            </List>
          </Card>
        ) : (
          <Card title="Deliverables">
            <EmptyState>No deliverables yet.</EmptyState>
          </Card>
        )}
      </Columns>
    </>
  );
}
