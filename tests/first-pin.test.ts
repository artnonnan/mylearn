import { describe, expect, it } from "vitest";
import { matchesEditPin } from "@/lib/firstPin";

describe("first PIN route", () => {
  it("accepts only the PIN that equals EDIT_PIN", () => {
    expect(matchesEditPin("246810", "246810")).toBe(true);
    expect(matchesEditPin(" 246810 ", "246810\n")).toBe(true);
    expect(matchesEditPin("246811", "246810")).toBe(false);
    expect(matchesEditPin("246810", undefined)).toBe(false);
    expect(matchesEditPin("", "")).toBe(false);
  });
});
