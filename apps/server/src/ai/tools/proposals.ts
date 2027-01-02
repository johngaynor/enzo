import { ConflictError } from "../../domain/errors.ts";

/** What the model reads once a change is proposed. */
export const PROPOSED = "Proposed. Nothing is changed until John confirms it.";

/**
 * The fields of an edit whose value isn't the saved one. Propose only these, so that
 * confirming writes nothing that the summary doesn't name, also when John edits the rest first.
 */
export function changedFields<Saved extends object>(
  saved: Saved,
  edit: Partial<Saved>,
): Partial<Saved> {
  const changed: Partial<Saved> = {};
  for (const field of Object.keys(edit) as (keyof Saved)[]) {
    if (edit[field] !== undefined && edit[field] !== saved[field]) {
      changed[field] = edit[field];
    }
  }
  return changed;
}

/** One thing that an edit changes, for a person. */
export type EditPart = {
  /** Names what is edited, such as `Rename the goal "Run" to "Swim"`. */
  first: string;
  /** Goes on from a part before it, such as `rename it to "Swim"`. */
  later: string;
};

/** All that an edit changes, in one line, or a refusal of an edit that changes nothing. */
export function editSummary(parts: readonly EditPart[]): string {
  const all = parts.map(({ first, later }, index) => (index === 0 ? first : later));
  const last = all.pop();
  if (last === undefined) {
    throw new ConflictError("That edit changes nothing.");
  }
  return all.length === 0 ? last : `${all.join(", ")} and ${last}`;
}
