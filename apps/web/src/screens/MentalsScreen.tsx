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
} from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { stressContributorQueries } from "../api/stressContributors.ts";
import { stressRatingQueries, useAddStressRating } from "../api/stressRatings.ts";
import { timeOf, weekdayDay } from "../days.ts";
import { useNow } from "../useNow.ts";
import { type CheckInDraft, CheckInFields } from "./CheckInFields.tsx";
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

/** Asks how stressful it is now, and why. It is empty again once the check-in is saved and in the list. */
function CheckInCard() {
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
    add.mutate(
      { level, note, adding: onList(draft.adding), relieving: onList(draft.relieving) },
      { onSuccess: () => setDraft(EMPTY_DRAFT) },
    );
  };

  return (
    <Card title="Check in">
      <CardBody>
        <CheckInFields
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
