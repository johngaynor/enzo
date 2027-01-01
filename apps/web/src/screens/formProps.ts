import type { Day } from "@enzo/shared";

/** What each dialog that adds or edits something takes. */
export type FormProps = {
  open: boolean;
  today: Day;
  /** Called as each save is sent. */
  onSend: () => void;
  onClose: () => void;
};
