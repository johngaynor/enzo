import { dayOf, type NamedContributor, type StressRatingWithContributors } from "@enzo/shared";
import {
  Button,
  Card,
  CardBody,
  EmptyState,
  ErrorMessage,
  LevelRow,
  List,
  Loader,
  PageHeader,
  RatingRow,
  TextArea,
} from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { stressRatingQueries, useAddStressRating } from "../api/stressRatings.ts";
import { timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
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

/** A form that saves how stressful it is now, and the check-ins of today below it, newest first. */
export function MentalsScreen() {
  const { now } = useNow(ASK_EVERY_MS);
  const today = dayOf(now);
  // The loader has read the day that the screen opens on. A new day is read while the screen is
  // open, and with `useSuspenseQuery` a failure of that would take the form's draft with it.
  const { data: ratings, error } = useQuery({
    ...stressRatingQueries.day(today),
    refetchInterval: ASK_EVERY_MS,
  });

  return (
    <>
      <PageHeader title="Mentals" eyebrow={weekdayDay(today, today)} />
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
    </>
  );
}
