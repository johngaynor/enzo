import {
  CONTRIBUTOR_ON_BOTH_SIDES,
  type EditStressRating,
  isOnOneSideOnly,
  type NamedContributor,
  type StressContributor,
  type StressRating,
  type StressRatingContributor,
  type StressRatingWithContributors,
} from "@enzo/shared";
import { ConflictError } from "./errors.ts";
import { noSuchContributor } from "./stressContributors.ts";

/** A contributor that a rating named, with the side it is on. */
export type ContributorOfRating = NamedContributor &
  Pick<StressRatingContributor, "ratingId" | "side">;

/** Each rating with its contributors on each side, in the order that `named` has them. */
export function withContributors(
  ratings: readonly StressRating[],
  named: readonly ContributorOfRating[],
): StressRatingWithContributors[] {
  return ratings.map((rating) => {
    const on = (side: ContributorOfRating["side"]) =>
      named
        .filter((one) => one.ratingId === rating.id && one.side === side)
        .map(({ id, name }) => ({ id, name }));
    return { ...rating, adding: on("adding"), relieving: on("relieving") };
  });
}

/**
 * Refuses contributors that don't fit a rating: one that doesn't exist, one that
 * would be on both sides, and a removed one that the rating doesn't have yet, in that
 * order. `contributors` is every one, also removed, and `saved` the rating as it is,
 * or nothing for a new one. A side that is left out stays as it is.
 */
export function refuseUnfitContributors(
  sent: Pick<EditStressRating, "adding" | "relieving">,
  contributors: readonly StressContributor[],
  saved?: Pick<StressRatingWithContributors, "adding" | "relieving">,
): void {
  const ids = [...(sent.adding ?? []), ...(sent.relieving ?? [])];
  const byId = new Map(contributors.map((contributor) => [contributor.id, contributor]));
  if (ids.some((id) => !byId.has(id))) {
    throw noSuchContributor();
  }
  const savedAdding = saved?.adding.map(({ id }) => id);
  const savedRelieving = saved?.relieving.map(({ id }) => id);
  const edited = {
    adding: sent.adding ?? savedAdding,
    relieving: sent.relieving ?? savedRelieving,
  };
  if (!isOnOneSideOnly(edited)) {
    throw new ConflictError(CONTRIBUTOR_ON_BOTH_SIDES, "contributor_on_both_sides");
  }
  const kept = new Set([...(savedAdding ?? []), ...(savedRelieving ?? [])]);
  if (ids.some((id) => !kept.has(id) && byId.get(id)?.removedAt !== null)) {
    throw new ConflictError(
      "That contributor was removed. Add it again to use it.",
      "contributor_removed",
    );
  }
}
