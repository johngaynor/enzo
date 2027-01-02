import type { ChatBoxDictation } from "@enzo/ui";
import { getRouteApi } from "@tanstack/react-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { useReachable } from "../api/connection.ts";
import { useTranscribeRecording } from "../api/transcriptions.ts";
import {
  canRecord,
  letGo,
  MAX_RECORDING_MS,
  openMicrophone,
  samplesOf,
  startRecording,
} from "../recorder.ts";
import { toWav } from "../wav.ts";

const root = getRouteApi("__root__");

/** A shorter recording is a slip of the finger. It isn't sent, and nothing is said of it. */
const MIN_RECORDING_MS = 500;

const REFUSED = "Enzo can't use the microphone. Allow it in the browser's settings.";
const NOTHING_HEARD = "Enzo heard nothing. Try again.";
const FAILED = "The recording couldn't be transcribed. Try again.";

export type DictationOptions = {
  /** Whether the server can transcribe. */
  canTranscribe: boolean;
  /** Whether the chat box shows. */
  hasBox: boolean;
  /** Gets what was said. */
  onText: (text: string) => void;
};

/** One dictation, from the press that starts it until its text is there. */
type Dictation = {
  /** Ends the recording, once there is one. */
  end: () => void;
  /** Whether its recording is over and on its way to becoming text. */
  isTranscribing: boolean;
  /** Gives up the request that sends it. */
  request: AbortController;
};

/**
 * The mic button of the chat box: what it shows, its presses, and what to say when a
 * dictation came to nothing. Without `dictation` there is no button.
 */
export function useDictation({ canTranscribe, hasBox, onText }: DictationOptions): {
  dictation?: ChatBoxDictation;
  message?: string;
} {
  const now = root.useRouteContext({ select: (context) => context.now });
  const reachable = useReachable();
  const { mutateAsync: transcribe } = useTranscribeRecording();
  const [state, setState] = useState<ChatBoxDictation["state"]>("idle");
  const [message, setMessage] = useState<string>();
  /** The dictation under way. What comes of any other is ignored. */
  const current = useRef<Dictation>(undefined);
  // The screen can have changed a lot between the press and the text, so the newest one gets it.
  const giveText = useRef(onText);
  useEffect(() => {
    giveText.current = onText;
  }, [onText]);

  const giveUp = useCallback(() => {
    const given = current.current;
    current.current = undefined;
    given?.end();
    given?.request.abort();
    setState("idle");
  }, []);

  const hasButton = canTranscribe && hasBox && canRecord();
  // The page is hidden while the server can't be reached, and nothing may record out of sight.
  const canGoOn = hasButton && reachable;
  useEffect(() => {
    // One that is being transcribed still ends up in the draft, which outlasts the box.
    if (!canGoOn && !current.current?.isTranscribing) {
      giveUp();
    }
  }, [canGoOn, giveUp]);
  // Leaving the screen ends either.
  useEffect(() => giveUp, [giveUp]);

  // A message goes with the button, and doesn't come back with it.
  if (!hasButton && message !== undefined) {
    setMessage(undefined);
  }

  const onStart = async () => {
    if (current.current) {
      return;
    }
    const mine: Dictation = {
      end: () => {},
      isTranscribing: false,
      request: new AbortController(),
    };
    current.current = mine;
    const isCurrent = () => current.current === mine;
    const finish = (line?: string) => {
      if (isCurrent()) {
        current.current = undefined;
        setState("idle");
        setMessage(line);
      }
    };
    setMessage(undefined);

    let microphone: MediaStream;
    try {
      microphone = await openMicrophone();
    } catch {
      finish(REFUSED);
      return;
    }
    if (!isCurrent()) {
      letGo(microphone);
      return;
    }

    let timer: ReturnType<typeof setTimeout> | undefined;
    let startedAt = 0;
    let endedAt: number | undefined;

    const onEnded = async (recorded: Blob) => {
      clearTimeout(timer);
      if (!isCurrent()) {
        return;
      }
      if ((endedAt ?? now().getTime()) - startedAt < MIN_RECORDING_MS) {
        finish();
        return;
      }
      mine.isTranscribing = true;
      setState("transcribing");
      try {
        const wav = toWav(await samplesOf(recorded));
        const { text } = await transcribe({ wav, signal: mine.request.signal });
        if (!isCurrent()) {
          return;
        }
        const said = text.trim();
        finish(said === "" ? NOTHING_HEARD : undefined);
        if (said !== "") {
          giveText.current(said);
        }
      } catch {
        finish(FAILED);
      }
    };

    try {
      const stop = startRecording(microphone, onEnded);
      startedAt = now().getTime();
      mine.end = () => {
        endedAt ??= now().getTime();
        stop();
      };
      timer = setTimeout(mine.end, MAX_RECORDING_MS);
      setState("recording");
    } catch {
      finish(FAILED);
    }
  };

  return {
    dictation: hasButton
      ? { state, onStart: () => void onStart(), onStop: () => current.current?.end() }
      : undefined,
    message: hasButton ? message : undefined,
  };
}
