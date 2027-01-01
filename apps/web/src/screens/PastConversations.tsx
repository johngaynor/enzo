import { type ConversationSummary, type Day, dayOf } from "@enzo/shared";
import { Button, EmptyState, List, ListRow, Trash2 } from "@enzo/ui";
import { Link } from "@tanstack/react-router";
import { dayOrToday } from "../days.ts";

export type PastConversationsProps = {
  /** Newest first. */
  conversations: readonly ConversationSummary[];
  /** The id of the one on the screen, which is marked. */
  openId: number | undefined;
  today: Day;
  /** Called as a row is chosen. */
  onChoose?: () => void;
  /** Called by a row's bin. The screen asks before it deletes anything. */
  onDelete: (conversation: ConversationSummary) => void;
};

/** The saved conversations, each as its first question and its date, to open one or delete it. */
export function PastConversations({
  conversations,
  openId,
  today,
  onChoose,
  onDelete,
}: PastConversationsProps) {
  if (conversations.length === 0) {
    return <EmptyState>No conversations yet.</EmptyState>;
  }
  return (
    <List>
      {conversations.map((conversation) => (
        <ListRow
          key={conversation.id}
          oneLine
          current={conversation.id === openId}
          title={
            <Link
              to="/chat/{-$conversationId}"
              params={{ conversationId: conversation.id }}
              onClick={onChoose}
            >
              {conversation.firstQuestion}
            </Link>
          }
          detail={dayOrToday(dayOf(new Date(conversation.startedAt)), today)}
          after={
            <Button
              variant="ghost"
              size="icon"
              aria-label={`Delete ${conversation.firstQuestion}`}
              onClick={() => onDelete(conversation)}
            >
              <Trash2 />
            </Button>
          }
        />
      ))}
    </List>
  );
}
