import { CircleAlert } from "lucide-react";
import { type ComponentProps, type ReactNode, useId } from "react";
import { cn } from "../../lib/cn.ts";

/**
 * The edge, text and focus ring of a control that holds a value. It sets no
 * height, since a text area is taller than one line. An error leaves the edge
 * as it is: the line under the field says what is wrong.
 */
export const fieldEdge = [
  "w-full min-w-0 px-(--control-px) rounded-lg border border-input bg-transparent text-ui text-foreground",
  "placeholder:text-muted-foreground outline-none",
  "focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
  "disabled:pointer-events-none disabled:opacity-50",
  // A finger needs a bigger target, and a phone zooms in on text under 16px.
  "pointer-coarse:min-h-11 pointer-coarse:text-base",
];

/** What links a control to its label, hint and error. */
type ControlProps = Pick<ComponentProps<"input">, "id" | "aria-describedby" | "aria-invalid">;

export type FieldProps = {
  /** The control's id. Without one, the field makes its own. */
  id?: string;
  label: string;
  /** Keeps the label for a screen reader only. */
  hideLabel?: boolean;
  /** What to know before filling the field in. */
  hint?: string;
  /** What is wrong with the value. */
  error?: string;
  className?: string;
  /** Renders the control with the props that link it. */
  children: (control: ControlProps) => ReactNode;
};

/** A sentence that says what is wrong, with its icon. A field's error and `ErrorMessage` share it. */
export function ErrorLine({ children, ...props }: Omit<ComponentProps<"p">, "className">) {
  return (
    <p
      {...props}
      className="flex items-start gap-1 text-xs font-medium wrap-anywhere text-destructive"
    >
      <CircleAlert aria-hidden="true" strokeWidth={1.75} className="size-4 shrink-0" />
      {children}
    </p>
  );
}

/**
 * The label, hint and error around a control. Only this package's own controls
 * use it. The ids are set while rendering, where Base UI's field sets them
 * afterwards, so the links are there in a string render too.
 */
export function Field({ id, label, hideLabel, hint, error, className, children }: FieldProps) {
  const ownId = useId();
  const controlId = id ?? ownId;
  const hintId = hint ? `${controlId}-hint` : undefined;
  const errorId = error ? `${controlId}-error` : undefined;

  return (
    <div data-slot="field" className={cn("flex w-full min-w-0 flex-col gap-1.5", className)}>
      <label
        data-slot="field-label"
        htmlFor={controlId}
        className={hideLabel ? "sr-only" : "text-xs font-medium text-muted-foreground"}
      >
        {label}
      </label>
      {children({
        id: controlId,
        "aria-describedby": [hintId, errorId].filter(Boolean).join(" ") || undefined,
        "aria-invalid": error ? true : undefined,
      })}
      {hint ? (
        <p
          data-slot="field-hint"
          id={hintId}
          className="text-xs wrap-anywhere text-muted-foreground"
        >
          {hint}
        </p>
      ) : null}
      {error ? (
        <ErrorLine data-slot="field-error" id={errorId}>
          {error}
        </ErrorLine>
      ) : null}
    </div>
  );
}
