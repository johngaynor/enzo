export type ChatStatusProps = {
  /** What is being done right now, such as "Reading Run a half marathon". */
  children: string;
};

/** Says what is being done while an answer is in progress. */
export function ChatStatus({ children }: ChatStatusProps) {
  return (
    <p
      data-slot="chat-status"
      role="status"
      className="text-sm wrap-anywhere text-muted-foreground pointer-coarse:text-base"
    >
      {children}
    </p>
  );
}
