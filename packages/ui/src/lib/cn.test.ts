import { describe, expect, it } from "vitest";
import { cn } from "./cn.ts";

describe("cn", () => {
  it("joins class names and skips empty ones", () => {
    expect(cn("flex", false, undefined, "gap-2")).toBe("flex gap-2");
  });

  it.each([
    ["px-2", "px-4"],
    ["shadow-raised", "shadow-none"],
    ["shadow-overlay", "shadow-none"],
    ["shadow-ring", "shadow-none"],
    ["text-lg", "text-ui"],
    ["text-lg", "text-display"],
    ["text-lg", "text-display-sm"],
    ["text-lg", "text-figure"],
  ])("lets the later of two conflicting classes win: %s, then %s", (earlier, later) => {
    expect(cn(earlier, later)).toBe(later);
  });

  it.each(["text-ui", "text-display", "text-display-sm", "text-figure"])(
    "keeps Enzo's text size beside a text colour: %s",
    (size) => {
      expect(cn("text-muted-foreground", size)).toBe(`text-muted-foreground ${size}`);
    },
  );
});
