import { dayOf } from "@enzo/shared";
import {
  Card,
  CardBody,
  ChevronRight,
  Columns,
  DateChangeRow,
  DetailList,
  EmptyState,
  LabelledText,
  List,
  PageHeader,
  ProgressBar,
  StatusLabel,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { goalQueries } from "../api/goals.ts";
import { momentWithYear, shortDay, slipBetween, weekdayDay } from "../days.ts";
import { DeliverableRow } from "./DeliverableRow.tsx";
import { paces } from "./statuses.ts";

const route = getRouteApi("/goals/$goalId");

/** One goal, to read: its deliverables, and beside them what it is, how it stands and how its target date has moved. */
export function GoalScreen() {
  const { goalId } = route.useParams();
  const { data: goal } = useSuspenseQuery(goalQueries.detail(goalId));
  const today = dayOf(route.useRouteContext({ select: (context) => context.now })());
  const { title, why, targetDate, status, progress, pace, deliverables, dateChanges } = goal;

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
      />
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
                <DeliverableRow key={deliverable.id} deliverable={deliverable} today={today} />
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
