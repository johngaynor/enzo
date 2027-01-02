import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "../../lib/cn.ts";
import { Button } from "../button/Button.tsx";
import { ignoreHeldEnter } from "../date-picker/Month.tsx";
import { TextField } from "../text-field/TextField.tsx";

export type QuickAddProps = {
  /** What the field asks for, such as "New task for today". Only a screen reader hears it. */
  label: string;
  placeholder: string;
  /** The button's words, such as "Add task". */
  submitLabel: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Called by Enter or the button, also with an empty value. The screen then checks it. */
  onSubmit: () => void;
  /** What is wrong with the value, or why the last one wasn't added. */
  error?: string;
  /** Whether the last one is still being saved. The field can be typed in, but not submitted. */
  pending?: boolean;
  /**
   * What else to ask, such as a `Select` for the day, between the field and the button.
   * Each control hides its label. They wrap under the field on the phone.
   */
  controls?: ReactNode;
  /** `secondary` on a screen whose one primary button is another, and under a list in a card of settings. */
  submitVariant?: "primary" | "secondary";
};

/** A field and its button on one line, to add one thing to a list by its title, and by `controls` if it has any. */
export function QuickAdd({
  label,
  placeholder,
  submitLabel,
  value,
  onValueChange,
  onSubmit,
  error,
  pending = false,
  controls,
  submitVariant = "primary",
}: QuickAddProps) {
  return (
    <form
      data-slot="quick-add"
      // The screen says what is wrong with the value, not the browser.
      noValidate
      // From the top, so that the button stays beside the field when an error shows under it.
      className={cn("flex items-start gap-2", controls && "flex-wrap")}
      onSubmit={(event) => {
        event.preventDefault();
        if (!pending) {
          onSubmit();
        }
      }}
      // A held Enter would submit again, by then with an empty field.
      onKeyDown={ignoreHeldEnter}
    >
      <TextField
        label={label}
        hideLabel
        placeholder={placeholder}
        value={value}
        onValueChange={(next) => onValueChange(next)}
        error={error}
        className={controls ? "grow basis-full md:basis-44" : "flex-1"}
      />
      {controls ? (
        // Its children are items of the form's own row, sized here whatever width they take elsewhere.
        // From `md` they share the line equally with the field, each with room for a day and its year.
        <div data-slot="quick-add-controls" className="contents *:w-auto *:grow md:*:basis-44">
          {controls}
        </div>
      ) : null}
      <Button variant={submitVariant} type="submit" disabled={pending}>
        <Plus aria-hidden="true" />
        {submitLabel}
      </Button>
    </form>
  );
}
