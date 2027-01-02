import { ArrowUp, Mic, Square } from "lucide-react";
import { type KeyboardEvent, type MouseEvent, type Ref, useRef } from "react";
import { cn } from "../../lib/cn.ts";
import { Button } from "../button/Button.tsx";
import { ignoreHeldEnter } from "../date-picker/Month.tsx";
import { Field } from "../field/Field.tsx";
import { Loader } from "../loader/Loader.tsx";
import { RunningMark } from "../status-label/StatusLabel.tsx";

export type ChatBoxProps = {
  /** What the box is for, such as "Ask Enzo". Only a screen reader hears it. */
  label: string;
  placeholder?: string;
  value: string;
  onValueChange: (value: string) => void;
  /** Called by Return or Send with the text as it was typed. The screen then empties `value`. */
  onSend: (text: string) => void;
  /** Called by Stop. */
  onStop: () => void;
  /** Whether an answer is in progress. The box can be typed in, but not sent. */
  busy?: boolean;
  /** What to know before sending, under the box. */
  note?: string;
  /** The mic button before Send. Leave it out where nothing can be dictated. */
  dictation?: ChatBoxDictation;
  /** Gets the text area, so that the screen can give it the focus. */
  textRef?: Ref<HTMLTextAreaElement>;
};

export type ChatBoxDictation = {
  /** What the mic button shows. While `transcribing` it can't be pressed. */
  state: "idle" | "recording" | "transcribing";
  /** Called by a press while `idle`. */
  onStart: () => void;
  /** Called by a press while `recording`. */
  onStop: () => void;
};

/** Safari ends a composed word before its key press, which then only has this code. */
const composingKeyCode = 229;

const micNames: Record<ChatBoxDictation["state"], string> = {
  idle: "Dictate a question",
  recording: "Stop recording",
  transcribing: "Transcribing",
};

/** The button that starts and ends a recording, and waits while it is transcribed. */
function MicButton({ state, onStart, onStop }: ChatBoxDictation) {
  const name = micNames[state];
  return (
    <Button
      variant={state === "recording" ? "secondary" : "ghost"}
      size="icon"
      aria-label={name}
      disabled={state === "transcribing"}
      // It is pressed to end a recording, and would lose the focus as that is transcribed.
      focusableWhenDisabled
      className="data-disabled:pointer-events-none"
      onClick={state === "recording" ? onStop : onStart}
      // A held Enter would end a recording right after it began.
      onKeyDown={ignoreHeldEnter}
    >
      {state === "idle" ? <Mic aria-hidden="true" /> : null}
      {/* A square would look like the button beside it that stops the answer. */}
      {state === "recording" ? <RunningMark /> : null}
      {state === "transcribing" ? (
        <span aria-hidden="true">
          <Loader label={name} size="small" />
        </span>
      ) : null}
    </Button>
  );
}

/**
 * The box that a chat's questions are typed in, with the button that sends a
 * question or stops its answer, and one to dictate with where that can be done.
 */
export function ChatBox({
  label,
  placeholder,
  value,
  onValueChange,
  onSend,
  onStop,
  busy = false,
  note,
  dictation,
  textRef,
}: ChatBoxProps) {
  const canSend = !busy && value.trim() !== "";

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== "Enter" || event.shiftKey) {
      return;
    }
    event.preventDefault();
    const composing = event.nativeEvent.isComposing || event.keyCode === composingKeyCode;
    if (canSend && !event.repeat && !composing) {
      onSend(value);
    }
  };

  // Whether the button was Stop when the press on it began. The answer can end before the press
  // does, and what was a press on Stop must not send what is typed.
  const pressedWhileBusy = useRef<boolean>(undefined);

  const onClick = (event: MouseEvent) => {
    const changed = pressedWhileBusy.current !== undefined && pressedWhileBusy.current !== busy;
    pressedWhileBusy.current = undefined;
    // The second click of a double one would land on what the first turned the button into.
    if (changed || event.detail > 1) {
      return;
    }
    if (busy) {
      onStop();
    } else if (canSend) {
      onSend(value);
    }
  };

  return (
    <Field label={label} hideLabel hint={note} className="gap-2">
      {(control) => (
        <div
          data-slot="chat-box-edge"
          className={cn(
            "flex items-end gap-2 rounded-xl border border-input bg-card p-2 pl-3",
            "pointer-coarse:gap-1 pointer-coarse:p-1 pointer-coarse:pl-3",
            "has-[textarea:focus-visible]:ring-2 has-[textarea:focus-visible]:ring-ring",
            "has-[textarea:focus-visible]:ring-offset-2 has-[textarea:focus-visible]:ring-offset-background",
          )}
        >
          <textarea
            {...control}
            ref={textRef}
            data-slot="chat-box-text"
            rows={1}
            placeholder={placeholder}
            value={value}
            onChange={(event) => onValueChange(event.currentTarget.value)}
            onKeyDown={onKeyDown}
            className={cn(
              "min-w-0 flex-1 resize-none bg-transparent text-sm outline-none placeholder:text-muted-foreground",
              // As high as its text, but always one line while it shows the placeholder.
              "field-sizing-content placeholder-shown:field-sizing-fixed",
              // One line is as high as the button, and there are six at most.
              "max-h-[calc(var(--control-h)+5lh)] py-[calc((var(--control-h)-1lh)/2)]",
              "pointer-coarse:max-h-[calc(--spacing(11)+5lh)] pointer-coarse:py-[calc((--spacing(11)-1lh)/2)]",
              // A phone zooms in on text under 16px.
              "pointer-coarse:text-base",
            )}
          />
          {dictation ? <MicButton {...dictation} /> : null}
          <Button
            variant={busy ? "secondary" : "primary"}
            size="icon"
            aria-label={busy ? "Stop the answer" : "Send question"}
            disabled={!busy && !canSend}
            // Stop turns into a disabled Send while it has the focus, which would be lost.
            focusableWhenDisabled
            className="data-disabled:pointer-events-none data-disabled:opacity-50"
            onClick={onClick}
            onPointerDown={() => {
              pressedWhileBusy.current = busy;
            }}
            onKeyDown={(event) => {
              // A held Enter would press Stop right after Send.
              ignoreHeldEnter(event);
              // A held key repeats, also once Stop has turned into Send. Only the first is a new press.
              if (!event.repeat && (event.key === "Enter" || event.key === " ")) {
                pressedWhileBusy.current = busy;
              }
            }}
          >
            {busy ? <Square aria-hidden="true" /> : <ArrowUp aria-hidden="true" />}
          </Button>
        </div>
      )}
    </Field>
  );
}
