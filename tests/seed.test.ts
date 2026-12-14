import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { SEED } from "../content/seed.mjs";
import { seedSql } from "../scripts/gen-seed.mjs";
import { checkQuestions } from "@/lib/mcp";

describe("starting content", () => {
  it("003_seed.sql is up to date with content/seed.mjs", () => {
    const file = readFileSync(join(import.meta.dirname, "..", "supabase", "migrations", "003_seed.sql"), "utf8");
    expect(file).toBe(seedSql());
  });

  it("has 4 categories, each with a planned path and real lessons in stage 1", () => {
    expect(SEED.map((c) => c.category.slug)).toEqual(["general", "psychology", "ai", "self-dev"]);
    for (const c of SEED) {
      expect(c.stages.length).toBeGreaterThanOrEqual(3);
      expect(c.stages[0].lessons.length).toBeGreaterThanOrEqual(2);
    }
  });

  it("every lesson is a 5-10 minute read with a valid quiz", () => {
    for (const c of SEED) {
      for (const s of c.stages) {
        for (const l of s.lessons) {
          expect(l.minutes, l.title).toBeGreaterThanOrEqual(5);
          expect(l.minutes, l.title).toBeLessThanOrEqual(10);
          expect(l.body.length, l.title).toBeGreaterThan(2500);
          expect(l.body, l.title).toMatch(/## สรุป/);
          expect(l.questions.length, l.title).toBeGreaterThanOrEqual(4);
          expect(() => checkQuestions(l.questions)).not.toThrow();
          for (const q of l.questions) {
            expect(q.choices, q.prompt).toHaveLength(4);
            expect(q.explanation.length, q.prompt).toBeGreaterThan(10);
          }
        }
      }
    }
  });

  it("right answers are not always in the same position", () => {
    const positions = SEED.flatMap((c) => c.stages.flatMap((s) => s.lessons.flatMap((l) => l.questions.map((q) => q.answer))));
    expect(new Set(positions).size).toBeGreaterThanOrEqual(3);
  });
});
