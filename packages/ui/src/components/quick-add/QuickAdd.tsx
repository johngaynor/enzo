import { Plus } from "lucide-react";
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
};

/** A field and its button on one line, to add one thing to a list by its title alone. */
export function QuickAdd({
  label,
  placeholder,
  submitLabel,
  value,
  onValueChange,
  onSubmit,
  error,
  pending = false,
}: QuickAddProps) {
  return (
    <form
      data-slot="quick-add"
      // The screen says what is wrong with the value, not the browser.
      noValidate
      // From the top, so that the button stays beside the field when an error shows under it.
      className="flex items-start gap-2"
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
        className="flex-1"
      />
      <Button variant="primary" type="submit" disabled={pending}>
        <Plus aria-hidden="true" />
        {submitLabel}
      </Button>
    </form>
  );
}
