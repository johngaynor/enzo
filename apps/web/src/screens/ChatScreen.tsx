import {
  type ChatStatus as ChatModelStatus,
  type ConversationSummary,
  dayOf,
  MAX_TURNS,
} from "@enzo/shared";
import {
  Button,
  buttonVariants,
  ChatAnswer,
  ChatBox,
  ChatLayout,
  ChatQuestion,
  ChatStatus,
  Confirmation,
  Dialog,
  EmptyState,
  ErrorMessage,
  History,
  Note,
  PageHeader,
  PageHeaderButton,
  Plus,
} from "@enzo/ui";
import { useQuery, useSuspenseQuery } from "@tanstack/react-query";
import { getRouteApi, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { type ChatTurn, EMPTY, type LimitAndCost, useChat } from "../api/chat.ts";
import { chatCostQueries } from "../api/chatCost.ts";
import { useChatStatus } from "../api/chatStatus.ts";
import { useReachable } from "../api/connection.ts";
import {
  conversationQueries,
  endedEarly,
  isAnswered,
  savedConversation,
  useDeleteConversation,
  withFinishedAnswers,
} from "../api/conversations.ts";
import { HttpError } from "../api/http.ts";
import { isSettingOn, monthlyLimit, settingQueries } from "../api/settings.ts";
import { useNewDay } from "../useNewDay.ts";
import { useNow } from "../useNow.ts";
import { AnswerText } from "./AnswerText.tsx";
import { PastConversations } from "./PastConversations.tsx";
import { ProposedChanges } from "./ProposedChanges.tsx";
import { useDictation } from "./useDictation.ts";
import { useWriteFailures } from "./useWriteFailures.ts";

const route = getRouteApi("/chat/{-$conversationId}");

const PAST = "Past conversations";

/** How often the server is asked what became of an answer that was cut off here. */
const READ_AGAIN_MS = 2_000;

/** Where a question goes, or why the answer is scripted and how to change that. */
function noteOf({ displayName, provider, runsOnThisMac, keyState }: ChatModelStatus): string {
  const confirm = "Enzo changes your data only after you confirm.";
  if (runsOnThisMac) {
    return `${confirm} ${displayName} answers on this Mac, and nothing leaves it.`;
  }
  if (provider !== null) {
    return `${confirm} Questions go to ${displayName} at ${provider}.`;
  }
  const why = keyState === "unusable" ? "The key file can't be used" : "No key is set up";
  return `${why}, so answers are scripted. Enter an Anthropic key in Settings.`;
}

/** What the server's sentences on a refusal speak of, as it is now. */
type Now = LimitAndCost & { aiIsOn: boolean };

/** Whether both are known and differ. One that couldn't be read says nothing. */
const hasChanged = <T,>(before: T | undefined, now: T | undefined) =>
  before !== undefined && now !== undefined && before !== now;

/** Whether the month's cost is known to be below the limit, or there is known to be none. */
const isBelowLimit = ({ limit, dollars }: LimitAndCost) =>
  limit === "off" || (limit !== undefined && dollars !== undefined && dollars < Number(limit));

/** Why a question has no finished answer: the server's sentence, or one about the past once that is no longer true. */
function failureOf({ failure, aiWasOff, overLimit }: ChatTurn, now: Now): string | undefined {
  if (aiWasOff && now.aiIsOn) {
    return "The AI was off, so there is no finished answer.";
  }
  const isPastLimit =
    overLimit !== undefined &&
    (isBelowLimit(now) ||
      // The sentence names both amounts.
      hasChanged(overLimit.limit, now.limit) ||
      hasChanged(overLimit.dollars, now.dollars));
  return isPastLimit
    ? "The chat had reached its monthly limit, so there is no finished answer."
    : failure;
}

type TurnProps = {
  /** Unknown until the server has saved a new conversation. */
  conversationId: number | undefined;
  turn: ChatTurn;
  failure: string | undefined;
  /** Given where it can be asked again. */
  onAskAgain?: () => void;
};

/** A question, and what has come of it so far. */
function Turn({ conversationId, turn, failure, onAskAgain }: TurnProps) {
  const { question, answer, source, changes = [], status } = turn;
  // The try that was answered is the last one.
  const number = turn.numbers.at(-1);
  return (
    <>
      <ChatQuestion>{question}</ChatQuestion>
      {answer.trim() === "" ? null : (
        <ChatAnswer source={source}>
          <AnswerText>{answer}</AnswerText>
        </ChatAnswer>
      )}
      {changes.length > 0 && conversationId !== undefined && number !== undefined ? (
        <ProposedChanges answer={{ conversationId, turn: number }} changes={changes} />
      ) : null}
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

/**
 * The conversation at the address. The live one shows while its answer is written, and until
 * the server has a later turn, such as one asked on the other device. An answer that was cut off
 * in it gives way to the whole one once the server has that. Otherwise it is the server's copy,
 * which the loader has read. With no id in the address it is an empty one, or the one begun there
 * that is about to get its address.
 */
function useConversation(conversationId: number | undefined) {
  const { chat, live } = useChat();
  // The server may still be writing the answers that ended early here.
  const cutOff =
    live.id === conversationId
      ? live.turns.filter(endedEarly).flatMap(({ numbers }) => numbers)
      : [];
  const { data: saved, error } = useQuery({
    ...conversationQueries.detail(conversationId ?? 0),
    enabled: conversationId !== undefined,
    select: savedConversation,
    refetchInterval: ({ state }) =>
      state.error instanceof HttpError || cutOff.every((turn) => isAnswered(state.data, turn))
        ? false
        : READ_AGAIN_MS,
  });
  const showsLive =
    conversationId === undefined
      ? live.isNew
      : live.id === conversationId &&
        (live.turns.at(-1)?.state === "answering" ||
          saved === undefined ||
          saved.lastTurn <= live.lastTurn);
  // With an address there is neither only for a moment, on the way to a new conversation.
  const conversation = showsLive ? withFinishedAnswers(live, saved) : (saved ?? EMPTY);
  return { chat, conversation, gone: error instanceof HttpError && error.status === 404 };
}

/** Where John asks Enzo a question, reads the answer as it is written, and finds the earlier ones. */
export function ChatScreen() {
  const { conversationId } = route.useParams();
  const { chat, conversation, gone } = useConversation(conversationId);
  const { data: conversations } = useSuspenseQuery(conversationQueries.list());
  const status = useChatStatus();
  const { data: settings, isError: settingsAreOld } = useSuspenseQuery(settingQueries.list());
  const navigate = useNavigate();
  const router = useRouter();
  const reachable = useReachable();
  const { now } = useNow();
  const { failures, clearFailures, showFailure } = useWriteFailures();
  const [draft, setDraft] = useState("");
  const [listOpen, setListOpen] = useState(false);
  // It is kept as it was picked, since its row may go while the question fades out.
  const [deleting, setDeleting] = useState<{ picked?: ConversationSummary; open: boolean }>({
    open: false,
  });

  /** Whether John is at this conversation's address, and not on the way to another. */
  const isAt = useCallback(
    (id: number | undefined) =>
      router.latestLocation.pathname ===
      router.buildLocation({ to: "/chat/{-$conversationId}", params: { conversationId: id } })
        .pathname,
    [router],
  );

  const remove = useDeleteConversation({
    onDeleted: (id) => {
      if (isAt(id)) {
        setDraft("");
        void navigate({
          to: "/chat/{-$conversationId}",
          params: { conversationId: undefined },
          replace: true,
        });
      }
    },
  });

  useEffect(() => {
    // The router shows a screen it has shown before while its loader runs, so this can come after
    // the loader has found that the conversation is gone.
    chat.remember(gone ? undefined : conversationId);
  }, [chat, conversationId, gone]);

  // A new conversation gets its address once the server has saved its first question.
  const newId = conversationId === undefined ? conversation.id : undefined;
  useEffect(() => {
    // John may have chosen another screen or conversation that is still loading.
    if (newId !== undefined && isAt(undefined)) {
      void navigate({
        to: "/chat/{-$conversationId}",
        params: { conversationId: newId },
        replace: true,
        resetScroll: false,
      });
    }
  }, [navigate, isAt, newId]);

  const { turns } = conversation;
  const last = turns.at(-1);
  const busy = last?.state === "answering";
  const aiIsOn = isSettingOn(settings, "use-ai");
  // While an answer is in progress the box stays, since Stop is in it.
  const off = !aiIsOn && !busy;
  const full = conversation.lastTurn >= MAX_TURNS && !busy;
  const canAsk = !off && !full;

  const boxText = useRef<HTMLTextAreaElement>(null);
  const { dictation, message } = useDictation({
    canTranscribe: status.canTranscribe,
    hasBox: canAsk,
    onText: (text) => {
      // John may have typed on meanwhile.
      setDraft((typed) => (/\S$/.test(typed) ? `${typed} ${text}` : typed + text));
      // Behind an open dialog, a Return that was meant for the dialog would send the text.
      if (!listOpen && !deleting.open) {
        boxText.current?.focus();
      }
    },
  });

  // Only a question that was refused at the limit says what the month has cost.
  const namesCost = turns.some(({ overLimit }) => overLimit !== undefined);
  const cost = useQuery({ ...chatCostQueries.thisMonth(), enabled: namesCost });
  const limitAndCost: LimitAndCost = {
    limit: settingsAreOld ? undefined : monthlyLimit(settings),
    dollars: cost.isSuccess ? cost.data.dollars : undefined,
  };
  // A new month begins at no cost, also while the screen is open.
  useNewDay(now, () => {
    if (namesCost) {
      void cost.refetch();
    }
  });

  const startNew = () => {
    chat.clear();
    clearFailures();
    void navigate({ to: "/chat/{-$conversationId}", params: { conversationId: undefined } });
  };

  const deleteConversation = ({ id }: ConversationSummary) =>
    showFailure(
      remove.mutateAsync(id),
      "The server didn't answer, so the conversation may already be deleted. Check the list before you delete it again.",
    );

  const list = (
    <PastConversations
      conversations={conversations}
      openId={conversationId}
      today={dayOf(now)}
      onChoose={() => setListOpen(false)}
      onDelete={(picked) => {
        setListOpen(false);
        setDeleting({ picked, open: true });
      }}
    />
  );

  return (
    <>
      <PageHeader
        title="Chat"
        actions={
          <>
            <PageHeaderButton
              icon={<History />}
              label={PAST}
              onClick={() => setListOpen(true)}
              narrowOnly
            />
            <PageHeaderButton
              icon={<Plus />}
              label="New conversation"
              onClick={() => {
                setDraft("");
                startNew();
              }}
            />
          </>
        }
      />
      {failures.map((line) => (
        <ErrorMessage key={line}>{line}</ErrorMessage>
      ))}
      <ChatLayout
        label="Conversation"
        conversation={conversation.key}
        turns={turns.length}
        side={{ title: PAST, children: list }}
        box={
          canAsk ? (
            <ChatBox
              label="Ask Enzo"
              placeholder="Ask about your goals and tasks"
              value={draft}
              onValueChange={setDraft}
              onSend={(question) => {
                chat.send(question, conversation);
                setDraft("");
              }}
              onStop={chat.stop}
              busy={busy}
              note={message ?? noteOf(status)}
              dictation={dictation}
              textRef={boxText}
            />
          ) : undefined
        }
      >
        {turns.length === 0 ? (
          <EmptyState>
            {off
              ? "Nothing asked yet."
              : 'Nothing asked yet. You can ask "What are my active goals?", "How close am I to a goal?" or "What is on the list for today?"'}
          </EmptyState>
        ) : (
          turns.map((turn) => (
            <Turn
              key={turn.id}
              conversationId={conversation.id}
              turn={turn}
              failure={failureOf(turn, { aiIsOn, ...limitAndCost })}
              onAskAgain={turn === last && canAsk ? () => chat.askAgain(conversation) : undefined}
            />
          ))
        )}
        {off ? (
          <>
            <Note>The AI is off, so nothing can be asked.</Note>
            <div>
              <Link to="/settings" className={buttonVariants()}>
                Open settings
              </Link>
            </div>
          </>
        ) : null}
        {full && !off ? (
          <>
            <Note>
              {`This conversation has reached its limit of ${MAX_TURNS} questions. Start a new one to go on.`}
            </Note>
            <div>
              {/* What John typed while the last answer was written goes along to the new one. */}
              <Button onClick={startNew}>New conversation</Button>
            </div>
          </>
        ) : null}
      </ChatLayout>
      <Dialog
        // It shows over the whole page, so it makes way for the unreachable screen.
        open={listOpen && reachable}
        onOpenChange={setListOpen}
        title={PAST}
        actions={
          <Button variant="ghost" onClick={() => setListOpen(false)}>
            Close
          </Button>
        }
      >
        {list}
      </Dialog>
      {deleting.picked ? (
        <Confirmation
          open={deleting.open && reachable}
          onOpenChange={(open) => setDeleting((before) => ({ ...before, open }))}
          title="Delete this conversation?"
          confirmLabel="Delete conversation"
          onConfirm={() => deleting.picked && deleteConversation(deleting.picked)}
        >
          <p>{`"${deleting.picked.firstQuestion}" will be deleted, with every question and answer in it.`}</p>
          {deleting.picked.hasConfirmedChange ? <p>Its changes can no longer be undone.</p> : null}
        </Confirmation>
      ) : null}
    </>
  );
}
