import { dayOf, type StressRatingWithContributors } from "@enzo/shared";
import { buttonVariants, Card, List, ListRow } from "@enzo/ui";
import { useQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { stressRatingQueries } from "../api/stressRatings.ts";
import { timeOf } from "../days.ts";
import { useNow } from "../useNow.ts";

/** How often it asks for the check-ins again and looks at the clock, both as the Mentals screen does. */
const ASK_EVERY_MS = 5_000;

/** When the last of today's check-ins was, its level, and how many there are. They come newest first. */
function detailOf(ratings: StressRatingWithContributors[]): string {
  const [last] = ratings;
  return last
    ? `Last stress check-in at ${timeOf(new Date(last.ratedAt))}, level ${last.level} · ${ratings.length} today`
    : "No stress check-ins today";
}

/**
 * The last stress check-in of today, in one row whose title and button both open
 * Mentals, which has no tab on the phone. There is no row when the check-ins can't be
 * read. It has its own look at the clock, so that the screen around it doesn't render
 * as often.
 */
export function MentalsRow() {
  const { now } = useNow(ASK_EVERY_MS);
  const ratings = useQuery({
    ...stressRatingQueries.day(dayOf(now)),
    refetchInterval: ASK_EVERY_MS,
  });
  // After a failed read a query still holds its old answer, so go by its status.
  if (!ratings.isSuccess) {
    return null;
  }

  return (
    <Card aria-label="Stress check-in">
      <List>
        <ListRow
          title={<Link to="/mentals">Mentals</Link>}
          detail={detailOf(ratings.data)}
          after={
            <Link to="/mentals" className={buttonVariants()}>
              Check in
            </Link>
          }
        />
      </List>
    </Card>
  );
}
