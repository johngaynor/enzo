import type { ChatEvent } from "@enzo/shared";
import { act } from "@testing-library/react";

/** A streamed answer that stays open until the test ends it. */
export type EventStream = {
  /** What the stubbed server answers with. */
  response: Response;
  /** Sends one event, and waits until the screen has taken it in. */
  send: (event: ChatEvent) => Promise<void>;
  /** Ends the stream as the server does. */
  end: () => Promise<void>;
  /** Loses the connection. */
  breakOff: () => Promise<void>;
};

/** One event as the server writes it. */
export function asServerSentEvent(event: unknown): string {
  return `data: ${JSON.stringify(event)}\n\n`;
}

/** Makes the answer to one question, which a test sends one event at a time. */
export function createEventStream(): EventStream {
  const encoder = new TextEncoder();
  let controller: ReadableStreamDefaultController<Uint8Array> | undefined;
  const body = new ReadableStream<Uint8Array>({
    start: (given) => {
      controller = given;
    },
  });
  const settled = (step: () => void) =>
    act(async () => {
      step();
      // The stream hands its pieces on in several small steps, all before the next timer.
      await new Promise((resolve) => setTimeout(resolve, 0));
    });

  return {
    response: new Response(body, { headers: { "content-type": "text/event-stream" } }),
    send: (event) => settled(() => controller?.enqueue(encoder.encode(asServerSentEvent(event)))),
    end: () => settled(() => controller?.close()),
    breakOff: () => settled(() => controller?.error(new TypeError("network error"))),
  };
}
