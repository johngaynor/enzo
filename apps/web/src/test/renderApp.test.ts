import { describe, expect, it, vi } from "vitest";
import { stubServer } from "./renderApp.tsx";

// What a request does after its test only shows in the next one, so these two run in order.
describe("a stubbed request that still waits when its test is over", () => {
  const limit = new AbortController();
  const failed = vi.fn();

  it("waits for its answer, or for the rest of one that has begun", async () => {
    const body = new ReadableStream({ start: (rest) => rest.enqueue(new Uint8Array(1)) });
    stubServer({ "/api/goals": () => new Promise(() => {}), "/api/tasks": new Response(body) });
    const { signal } = limit;

    fetch("/api/goals", { signal }).catch(() => failed("no answer"));
    const response = await fetch("/api/tasks", { signal });
    response.text().catch(() => failed("half an answer"));

    expect(failed).not.toHaveBeenCalled();
  });

  it("doesn't fail once its time limit runs out, since nothing is there to be told", async () => {
    limit.abort(new DOMException("Too slow", "TimeoutError"));
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(failed).not.toHaveBeenCalled();
  });
});
