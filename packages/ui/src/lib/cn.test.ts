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
  ])("lets the later of two conflicting classes win: %s, then %s", (earlier, later) => {
    expect(cn(earlier, later)).toBe(later);
  });

  it("keeps Enzo's text size beside a text colour", () => {
    expect(cn("text-muted-foreground", "text-ui")).toBe("text-muted-foreground text-ui");
  });
});
