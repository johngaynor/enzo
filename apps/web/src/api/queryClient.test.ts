import { describe, expect, it } from "vitest";
import { HttpError, UnreachableError } from "./http.ts";
import { shouldRetry } from "./queryClient.ts";

describe("shouldRetry", () => {
  it("asks again when there was no answer, up to the limit", () => {
    const noAnswer = new UnreachableError(new TypeError("Failed to fetch"));

    expect(shouldRetry(0, noAnswer, 1)).toBe(true);
    expect(shouldRetry(1, noAnswer, 1)).toBe(false);
  });

  it("doesn't ask again after an answer, an error or a wrong shape", () => {
    expect(shouldRetry(0, new HttpError(500, undefined), 1)).toBe(false);
    expect(shouldRetry(0, new Error("Wrong shape"), 1)).toBe(false);
  });
});
