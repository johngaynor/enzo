import {
  Button,
  ChatAnswer,
  ChatBox,
  ChatLayout,
  ChatQuestion,
  ChatStatus,
  EmptyState,
  ErrorMessage,
  PageHeader,
  PageHeaderButton,
  Plus,
} from "@enzo/ui";
import { useState } from "react";
import { type ChatTurn, useChat } from "../api/chat.ts";
import { AnswerText } from "./AnswerText.tsx";

/** A question, and what has come of it so far. `onAskAgain` is given where it can be asked again. */
function Turn({ turn, onAskAgain }: { turn: ChatTurn; onAskAgain?: () => void }) {
  const { question, answer, source, status, failure } = turn;
  return (
    <>
      <ChatQuestion>{question}</ChatQuestion>
      {answer.trim() === "" ? null : (
        <ChatAnswer source={source}>
          <AnswerText>{answer}</AnswerText>
        </ChatAnswer>
      )}
      {status ? <ChatStatus>{status}</ChatStatus> : null}
      {failure ? <ErrorMessage>{failure}</ErrorMessage> : null}
      {failure && onAskAgain ? (
        <div>
          <Button onClick={onAskAgain}>Ask again</Button>
        </div>
      ) : null}
    </>
  );
}

/** Where John asks Enzo a question and reads the answer as it is written. */
export function ChatScreen() {
  const { chat, turns } = useChat();
  const [draft, setDraft] = useState("");
  const last = turns.at(-1);

  return (
    <>
      <PageHeader
        title="Chat"
        actions={
          <PageHeaderButton
            icon={<Plus />}
            label="New conversation"
            onClick={() => {
              chat.clear();
              setDraft("");
            }}
          />
        }
      />
      <ChatLayout
        label="Conversation"
        turns={turns.length}
        box={
          <ChatBox
            label="Ask Enzo"
            placeholder="Ask about your goals and tasks"
            value={draft}
            onValueChange={setDraft}
            onSend={(question) => {
              chat.send(question);
              setDraft("");
            }}
            onStop={chat.stop}
            busy={last?.state === "answering"}
            note="Enzo can read your data and can't change it."
          />
        }
      >
        {turns.length === 0 ? (
          <EmptyState>
            Nothing asked yet. You can ask "What are my active goals?", "How close am I to a goal?"
            or "What is on the list for today?"
          </EmptyState>
        ) : (
          turns.map((turn) => (
            <Turn
              key={turn.id}
              turn={turn}
              onAskAgain={turn === last ? () => chat.askAgain() : undefined}
            />
          ))
        )}
      </ChatLayout>
    </>
  );
}
