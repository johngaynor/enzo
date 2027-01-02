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
  PageHeader,
  RatingRow,
  TextArea,
} from "@enzo/ui";
import { useQueries, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { stressRatingQueries, useAddStressRating } from "../api/stressRatings.ts";
import { dayRange, timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { pastWeeks } from "../workTime.ts";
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

/** Asks how stressful it is now. It is empty again once the check-in is saved and in the list. */
function CheckInCard() {
  const [level, setLevel] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const add = useAddStressRating();

  const save = () => {
    if (level === null) {
      return;
    }
    add.mutate(
      { level, note },
      {
        onSuccess: () => {
          setLevel(null);
          setNote("");
        },
      },
    );
  };

  return (
    <Card title="Check in">
      <CardBody>
        <RatingRow
          label="Stress right now, from 1 (lowest) to 5 (highest)"
          name="Stress"
          value={level}
          onValueChange={setLevel}
          disabled={add.isPending}
        />
        <TextArea
          label="Note (optional)"
          rows={2}
          placeholder="Stays with this check-in on the Mac Studio"
          value={note}
          onChange={(event) => setNote(event.target.value)}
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

  return (
    <>
      <PageHeader title="Mentals" eyebrow={weekdayDay(today, today)} />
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
        <CheckInCard />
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
                <LevelRow
                  key={rating.id}
                  time={timeOf(new Date(rating.ratedAt))}
                  label="Stress"
                  level={rating.level}
                  lines={linesOf(rating)}
                />
              ))}
            </List>
          )}
        </Card>
      </Columns>
    </>
  );
}
