import { describe, expect, it } from "vitest";
import { cn } from "./cn.ts";

describe("cn", () => {
  it("joins class names and skips empty ones", () => {
    expect(cn("flex", false, undefined, "gap-2")).toBe("flex gap-2");
  });

  it("lets the later of two conflicting classes win", () => {
    expect(cn("px-2", "px-4")).toBe("px-4");
  });
});
