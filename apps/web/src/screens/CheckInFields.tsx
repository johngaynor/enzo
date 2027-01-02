import type { NamedContributor } from "@enzo/shared";
import { ChoicePicker, RatingRow, TextArea } from "@enzo/ui";

/** What the fields of a check-in hold. */
export type CheckInDraft = {
  /** From 1 to 5, or `null` until one is pressed. */
  level: number | null;
  /** The ids of the contributors pressed on each side. One may have left the list since. */
  adding: number[];
  relieving: number[];
  note: string;
};

export type CheckInFieldsProps = {
  /** What the level is of and which end is which, such as "Stress right now, from 1 (lowest) to 5 (highest)". */
  levelLabel: string;
  draft: CheckInDraft;
  /** Called with the part of the draft that changed. */
  onChange: (part: Partial<CheckInDraft>) => void;
  /** What can be pressed on either side. With none, the form asks for neither side. */
  contributors: NamedContributor[];
  /** Turns every field off, such as while the check-in is being saved. */
  disabled: boolean;
};

/** The fields of a check-in: its level, what adds to the stress and what relieves it, and a note. */
export function CheckInFields({
  levelLabel,
  draft,
  onChange,
  contributors,
  disabled,
}: CheckInFieldsProps) {
  const names = contributors.map(({ name }) => name);
  const namesOf = (ids: number[]) =>
    contributors.filter(({ id }) => ids.includes(id)).map(({ name }) => name);
  const idsOf = (pressed: string[]) =>
    contributors.filter(({ name }) => pressed.includes(name)).map(({ id }) => id);
  const adding = namesOf(draft.adding);
  const relieving = namesOf(draft.relieving);

  return (
    <>
      <RatingRow
        label={levelLabel}
        name="Stress"
        value={draft.level}
        onValueChange={(level) => onChange({ level })}
        disabled={disabled}
      />
      {contributors.length > 0 ? (
        <>
          <ChoicePicker
            label="What is adding to it"
            choices={names}
            value={adding}
            unavailable={disabled ? names : relieving}
            onValueChange={(pressed) => onChange({ adding: idsOf(pressed) })}
          />
          <ChoicePicker
            label="What is relieving it"
            choices={names}
            value={relieving}
            unavailable={disabled ? names : adding}
            onValueChange={(pressed) => onChange({ relieving: idsOf(pressed) })}
          />
        </>
      ) : null}
      <TextArea
        label="Note (optional)"
        rows={2}
        placeholder="Stays with this check-in on the Mac Studio"
        value={draft.note}
        onChange={(event) => onChange({ note: event.target.value })}
        disabled={disabled}
      />
    </>
  );
}
