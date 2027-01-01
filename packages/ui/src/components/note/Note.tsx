import { Info } from "lucide-react";

export type NoteProps = {
  /** One or two plain sentences on how the screen works right now. */
  children: string;
};

/**
 * Says something worth knowing before using a screen, above its cards. It is
 * there from the start, so a screen reader meets it in its place and isn't
 * interrupted by it.
 */
export function Note({ children }: NoteProps) {
  return (
    <div
      data-slot="note"
      className="flex items-start gap-2 rounded-lg bg-info-subtle px-3 py-2 text-ui"
    >
      <Info aria-hidden="true" strokeWidth={1.75} className="mt-px size-4 shrink-0 text-info" />
      <p>{children}</p>
    </div>
  );
}
