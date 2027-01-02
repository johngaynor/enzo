import {
  type Day,
  dayOf,
  type NamedContributor,
  type StressRatingWithContributors,
  type StressWeek,
} from "@enzo/shared";
import {
  AmountRow,
  Button,
  Card,
  CardBody,
  CardNote,
  Columns,
  DetailList,
  EmptyState,
  ErrorMessage,
  Figure,
  LevelRow,
  List,
  Loader,
  Menu,
  PageHeader,
  Pencil,
} from "@enzo/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { stressContributorQueries } from "../api/stressContributors.ts";
import { stressRatingQueries, useAddStressRating } from "../api/stressRatings.ts";
import { dayRange, timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { pastWeeks } from "../workTime.ts";
import { type CheckInDraft, CheckInFields } from "./CheckInFields.tsx";
import { useCheckInActions } from "./useCheckInActions.tsx";
import { useWriteFailures } from "./useWriteFailures.ts";
import { whyFailed } from "./writeFailed.ts";

/**
 * How often the screen asks for the check-ins again, for one saved on another device. It
 * looks at the clock as often, so that one made just after midnight shows as soon.
 */
const ASK_EVERY_MS = 5_000;

const checkInCount = (count: number) => `${count} ${count === 1 ? "check-in" : "check-ins"}`;

const namesOf = (contributors: NamedContributor[]) =>
  contributors.map(({ name }) => name).join(", ");

/** What a check-in says beside its level: a line for each side and for the note, if it has them. */
function linesOf({ adding, relieving, note }: StressRatingWithContributors): string[] {
  return [
    ...(adding.length > 0 ? [`Adding: ${namesOf(adding)}`] : []),
    ...(relieving.length > 0 ? [`Relieving: ${namesOf(relieving)}`] : []),
    ...(note === null ? [] : [note]),
  ];
}

const EMPTY_DRAFT: CheckInDraft = { level: null, adding: [], relieving: [], note: "" };

/**
 * Asks how stressful it is now, and why. It is empty again once the check-in is saved and
 * in the list. `onSend` is called as each save is sent.
 */
function CheckInCard({ onSend }: { onSend: () => void }) {
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const add = useAddStressRating();
  // Without them the form still saves a level and a note, so a failed read shows nowhere.
  const { data: contributors = [] } = useQuery(stressContributorQueries.list());
  const { level, note } = draft;

  const save = () => {
    if (level === null) {
      return;
    }
    // One that left the list since it was pressed no longer shows, and the server would refuse it.
    const onList = (ids: number[]) => ids.filter((id) => contributors.some((one) => one.id === id));
    onSend();
    add.mutate(
      { level, note, adding: onList(draft.adding), relieving: onList(draft.relieving) },
      { onSuccess: () => setDraft(EMPTY_DRAFT) },
    );
  };

  return (
    <Card title="Check in">
      <CardBody>
        <CheckInFields
          levelLabel="Stress right now, from 1 (lowest) to 5 (highest)"
          draft={draft}
          onChange={(part) => setDraft((now) => ({ ...now, ...part }))}
          contributors={contributors}
          disabled={add.isPending}
        />
        {add.error ? (
          <ErrorMessage>
            {whyFailed(
              add.error,
              "The server didn't answer, so this check-in may already be saved. Check the list before you save it again.",
            )}
          </ErrorMessage>
        ) : null}
        {/* Around the button, which the card's body would otherwise stretch to its full width. */}
        <div>
          <Button variant="primary" disabled={level === null || add.isPending} onClick={save}>
            Save check-in
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

type CheckInRowProps = {
  rating: StressRatingWithContributors;
  onEdit: () => void;
  onDelete: () => void;
};

/** One of today's check-ins, with a menu to edit or delete it. */
function CheckInRow({ rating, onEdit, onDelete }: CheckInRowProps) {
  const time = timeOf(new Date(rating.ratedAt));
  return (
    <LevelRow
      time={time}
      label="Stress"
      level={rating.level}
      lines={linesOf(rating)}
      after={
        <Menu
          label={`Open the menu for the check-in at ${time}`}
          items={[
            { label: "Edit check-in", icon: <Pencil />, onSelect: onEdit },
            { label: "Delete check-in", destructive: true, onSelect: onDelete },
          ]}
        />
      }
    />
  );
}

/** The check-ins of the week that holds today: how many, their levels, and what they named. */
function WeekCard({ week, today }: { week: StressWeek; today: Day }) {
  const { firstDay, lastDay, count, lowest, highest, contributors } = week;
  const levels = lowest === highest ? `level ${lowest}` : `levels from ${lowest} to ${highest}`;
  return (
    <Card title="This week" caption={dayRange(firstDay, lastDay, today)}>
      <CardBody>
        <Figure
          value={count === 0 ? "–" : checkInCount(count)}
          label={count === 0 ? "no check-ins this week" : levels}
        />
        {contributors.length === 0 ? null : (
          <>
            <CardNote>How many check-ins named each contributor</CardNote>
            <DetailList
              details={contributors.map(({ name, adding, relieving }) => ({
                label: name,
                value: `Adding ${adding} · Relieving ${relieving}`,
              }))}
            />
          </>
        )}
      </CardBody>
    </Card>
  );
}

/** What a past week held, such as "14 check-ins, levels 1 to 5", or "–" for nothing. */
function pastWeekText({ count, lowest, highest }: StressWeek): string {
  if (count === 0) {
    return "–";
  }
  const levels = lowest === highest ? `level ${lowest}` : `levels ${lowest} to ${highest}`;
  return `${checkInCount(count)}, ${levels}`;
}

/** The check-ins of weeks that are over: how many, and their levels. */
function PastWeeksCard({ weeks, today }: { weeks: StressWeek[]; today: Day }) {
  return (
    <Card title="Past weeks">
      <List>
        {weeks.map((week) => (
          <AmountRow
            key={week.firstDay}
            name={dayRange(week.firstDay, week.lastDay, today)}
            amount={pastWeekText(week)}
          />
        ))}
      </List>
    </Card>
  );
}

/**
 * A form that saves how stressful it is now, and the check-ins of today below it, newest
 * first. This week and the three before it stand at the side, and below them on the phone.
 */
export function MentalsScreen() {
  const { now } = useNow(ASK_EVERY_MS);
  const today = dayOf(now);
  // The loader has read the day that the screen opens on. A new day is read while the screen is
  // open, and with `useSuspenseQuery` a failure of that would take the form's draft with it.
  const { data: ratings, error } = useQuery({
    ...stressRatingQueries.day(today),
    refetchInterval: ASK_EVERY_MS,
  });
  const week = useQuery({ ...stressRatingQueries.week(today), refetchInterval: ASK_EVERY_MS });
  const pastReads = useQueries({
    queries: pastWeeks(today).map(({ firstDay }) => ({
      ...stressRatingQueries.week(firstDay),
      refetchInterval: ASK_EVERY_MS,
    })),
  });
  // After a failed read a query still holds its old answer, so both cards go by its status.
  const past = pastReads.flatMap((read) => (read.isSuccess ? [read.data] : []));
  const weekCard = week.isSuccess && <WeekCard week={week.data} today={today} />;
  const pastWeeksCard = past.length === pastReads.length && (
    <PastWeeksCard weeks={past} today={today} />
  );
  const { failures, clearFailures, showFailure } = useWriteFailures();
  const { edit, askToDelete, dialogs } = useCheckInActions({ clearFailures, showFailure });

  return (
    <>
      <PageHeader title="Mentals" eyebrow={weekdayDay(today, today)} />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      {dialogs}
      <Columns
        keepSide
        side={
          (weekCard || pastWeeksCard) && (
            <>
              {weekCard}
              {pastWeeksCard}
            </>
          )
        }
      >
        <CheckInCard onSend={clearFailures} />
        <Card
          title="Today's check-ins"
          caption={ratings?.length ? checkInCount(ratings.length) : null}
        >
          {ratings === undefined ? (
            <EmptyState mark={error ? undefined : <Loader label="Loading" />}>
              {error ? error.message : "Loading…"}
            </EmptyState>
          ) : ratings.length === 0 ? (
            <EmptyState>No check-ins today.</EmptyState>
          ) : (
            <List>
              {ratings.map((rating) => (
                <CheckInRow
                  key={rating.id}
                  rating={rating}
                  onEdit={() => edit(rating)}
                  onDelete={() => askToDelete(rating)}
                />
              ))}
            </List>
          )}
        </Card>
      </Columns>
    </>
  );
}
