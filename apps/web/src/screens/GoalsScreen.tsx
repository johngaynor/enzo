import { type Day, dayOf, type GoalPace, type GoalWithStatus } from "@enzo/shared";
import {
  Card,
  CardBody,
  CardGrid,
  CardNote,
  EmptyState,
  List,
  ListRow,
  PageHeader,
  ProgressBar,
  StatusLabel,
} from "@enzo/ui";
import { useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link } from "@tanstack/react-router";
import { goalQueries } from "../api/goals.ts";
import { quarterOf, shortDay } from "../days.ts";

const route = getRouteApi("/goals/");

const paces = { on_pace: "on-pace", off_pace: "off-pace" } as const satisfies Record<
  GoalPace,
  string
>;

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

function ActiveGoal({ goal, today }: { goal: GoalWithStatus; today: Day }) {
  const { why, progress, pace } = goal;
  return (
    <Card
      title={<GoalLink goal={goal} />}
      caption={`by ${shortDay(goal.targetDate, today)}`}
      status={pace && <StatusLabel status={paces[pace]} />}
    >
      <CardBody>
        {why ? <CardNote>{why}</CardNote> : null}
        <ProgressBar
          done={progress.finished}
          total={progress.total}
          label="Deliverables finished"
        />
      </CardBody>
    </Card>
  );
}

/** Every goal: the active ones as cards, then the ones that are over, in a card for each status. */
export function GoalsScreen() {
  const { data: goals } = useSuspenseQuery(goalQueries.list());
  const now = route.useRouteContext({ select: (context) => context.now })();
  const today = dayOf(now);
  const active = goals.filter((goal) => goal.status === "active");

  return (
    <>
      <PageHeader title="Goals" eyebrow={quarterOf(now)} />
      {active.length > 0 ? (
        <CardGrid>
          {active.map((goal) => (
            <ActiveGoal key={goal.id} goal={goal} today={today} />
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
                  after={<StatusLabel status={status} />}
                />
              ))}
            </List>
          </Card>
        ) : null;
      })}
    </>
  );
}
