import type { StressContributor } from "@enzo/shared";
import { ConflictError, NotFoundError } from "./errors.ts";

export function noSuchContributor(): NotFoundError {
  return new NotFoundError("There is no contributor with that number.");
}

/** The contributors on the list for new ratings, which are those that aren't removed. */
export function onList(contributors: readonly StressContributor[]): StressContributor[] {
  return contributors.filter(({ removedAt }) => removedAt === null);
}

/** The contributor on the list with an id. Refuses one that is missing or removed. */
export function contributorOrRefuse(
  contributors: readonly StressContributor[],
  id: number,
): StressContributor {
  const found = onList(contributors).find((contributor) => contributor.id === id);
  if (!found) {
    throw noSuchContributor();
  }
  return found;
}

/**
 * The removed contributor that adding a name puts back, or undefined when the name is
 * new. Refuses the name of one on the list. `contributors` is every one, also removed.
 */
export function removedWithName(
  contributors: readonly StressContributor[],
  name: string,
): StressContributor | undefined {
  const found = withName(contributors, name);
  if (found && found.removedAt === null) {
    throw nameTaken("Another contributor has that name.");
  }
  return found;
}

/**
 * Refuses to give a contributor the name of another one, also of a removed one, which
 * could then not be put back. Its own name in other letters is fine.
 */
export function refuseTakenName(
  contributors: readonly StressContributor[],
  id: number,
  name: string,
): void {
  const others = contributors.filter((contributor) => contributor.id !== id);
  const found = withName(others, name);
  if (found) {
    throw nameTaken(
      found.removedAt === null
        ? "Another contributor has that name."
        : "A removed contributor has that name. Add it again to use it.",
    );
  }
}

/** The contributor with a name, whatever the case of the letters. */
function withName(
  contributors: readonly StressContributor[],
  name: string,
): StressContributor | undefined {
  return contributors.find((other) => other.name.toLowerCase() === name.toLowerCase());
}

function nameTaken(message: string): ConflictError {
  return new ConflictError(message, "name_taken");
}
