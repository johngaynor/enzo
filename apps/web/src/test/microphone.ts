import { onTestFinished, vi } from "vitest";

export type MicrophoneOptions = {
  /** What comes of asking for the microphone: it resolves when given, and rejects when refused. */
  ask?: () => Promise<unknown>;
  /** Whether a recording can't be started, though the microphone was given. */
  cannotStart?: boolean;
  /** Whether what was recorded can't be decoded. */
  cannotDecode?: boolean;
  /** How long the decoded recording is. It has two channels, of 0.5 and of 0. */
  seconds?: number;
};

/**
 * Gives the page a made-up microphone, recorder and decoder, none of which jsdom has.
 * They are gone again once the test is over.
 */
export function stubMicrophone({
  ask = async () => {},
  cannotStart = false,
  cannotDecode = false,
  seconds = 1,
}: MicrophoneOptions = {}) {
  let asked = 0;
  let given = 0;
  let open = 0;
  let recorder: StubRecorder | undefined;

  class StubRecorder extends EventTarget {
    state = "inactive";
    readonly mimeType = "audio/made-up";

    start() {
      if (cannotStart) {
        throw new DOMException("Made up", "NotSupportedError");
      }
      this.state = "recording";
      recorder = this;
    }

    stop() {
      this.state = "inactive";
      // As in a browser, both events come later.
      queueMicrotask(() => {
        const data = new Blob(["made-up sound"]);
        this.dispatchEvent(Object.assign(new Event("dataavailable"), { data }));
        this.dispatchEvent(new Event("stop"));
      });
    }
  }

  class StubAudioContext {
    readonly sampleRate: number;

    constructor(_channels: number, _length: number, sampleRate: number) {
      this.sampleRate = sampleRate;
    }

    async decodeAudioData() {
      if (cannotDecode) {
        throw new DOMException("Made up", "EncodingError");
      }
      // A decoder gives the sound at the rate of its context.
      const length = seconds * this.sampleRate;
      const channels = [new Float32Array(length).fill(0.5), new Float32Array(length)];
      return {
        length,
        numberOfChannels: channels.length,
        getChannelData: (channel: number) => channels[channel],
      };
    }
  }

  const getUserMedia = async () => {
    asked += 1;
    await ask();
    given += 1;
    open += 1;
    let isOpen = true;
    const stop = () => {
      open -= isOpen ? 1 : 0;
      isOpen = false;
    };
    return { getTracks: () => [{ stop }] };
  };

  vi.stubGlobal("isSecureContext", true);
  vi.stubGlobal("MediaRecorder", StubRecorder);
  vi.stubGlobal("OfflineAudioContext", StubAudioContext);
  Object.defineProperty(navigator, "mediaDevices", {
    configurable: true,
    value: { getUserMedia },
  });
  onTestFinished(() => {
    Reflect.deleteProperty(navigator, "mediaDevices");
  });

  return {
    /** How many times the page has asked for the microphone. */
    asked: () => asked,
    /** How many times it was given. */
    given: () => given,
    /** Whether the page still holds it. */
    isOpen: () => open > 0,
    /** Ends the recording as the browser does by itself, such as when the microphone is unplugged. */
    unplug: () => recorder?.stop(),
  };
}
