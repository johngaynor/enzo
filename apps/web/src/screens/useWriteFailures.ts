import { useState } from "react";
import { whyFailed } from "./writeFailed.ts";

/**
 * Why each write that no dialog is open for has failed since the last write, for the
 * lines under the screen's header. Several can wait, and each may be refused. They
 * aren't read from the mutation, which knows only its last write.
 */
export function useWriteFailures() {
  const [failures, setFailures] = useState<string[]>([]);
  const clearFailures = () => setFailures([]);

  /** Shows why a write failed that no dialog is open for any more. */
  const showFailure = (write: Promise<unknown>, unanswered: string) => {
    clearFailures();
    write.catch((error: Error) => {
      const line = whyFailed(error, unanswered);
      setFailures((lines) => (lines.includes(line) ? lines : [...lines, line]));
    });
  };

  return { failures, clearFailures, showFailure };
}
