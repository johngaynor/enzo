export type ChatQuestionProps = {
  /** What was asked, as it was typed. */
  children: string;
};

/** What John asked in a chat, at the right of the column. */
export function ChatQuestion({ children }: ChatQuestionProps) {
  return (
    <p
      data-slot="chat-question"
      className="ml-auto w-fit max-w-4/5 rounded-xl bg-muted px-3 py-2 text-sm whitespace-pre-wrap wrap-anywhere pointer-coarse:text-base"
    >
      {children}
    </p>
  );
}
