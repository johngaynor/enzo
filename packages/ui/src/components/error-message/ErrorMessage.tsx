import { ErrorLine } from "../field/Field.tsx";

export type ErrorMessageProps = {
  /** One plain sentence on what went wrong, such as the server's own. */
  children: string;
};

/**
 * Says why something that was asked for didn't happen, in the look of a field's
 * error. A screen reader announces it as soon as it shows.
 */
export function ErrorMessage({ children }: ErrorMessageProps) {
  return (
    <ErrorLine data-slot="error-message" role="alert">
      {children}
    </ErrorLine>
  );
}
