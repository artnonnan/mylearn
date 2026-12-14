import { describe, expect, it } from "vitest";
import { CATEGORY_BASE, levelFromXp, titleFor, xpForLevel } from "@/lib/levels";
import { addDays, computeProgress, dueQuestions, examQuestions, shuffledChoices, studyStreak } from "@/lib/progress";
import type { Data } from "@/lib/data";
import type { Attempt, Lesson, Question, Stage } from "@/lib/types";

const cat = { id: "c1", slug: "general", name: "ทั่วไป", icon: "🌏", color: "#fff", description: "", sort_order: 1, archived: false };
const stage = (id: string, n: number, extra: Partial<Stage> = {}): Stage => ({
  id, category_id: "c1", title: `ขั้น ${n}`, description: "", sort_order: n, pass_percent: 80, exam_size: 3, archived: false, ...extra,
});
const lesson = (id: string, stageId: string, n: number): Lesson => ({
  id, stage_id: stageId, title: id, summary: "", body: "", minutes: 6, xp: 20, sort_order: n, archived: false, updated_at: "",
});
const question = (id: string, stageId: string, lessonId: string | null): Question => ({
  id, stage_id: stageId, lesson_id: lessonId, prompt: id, choices: ["a", "b", "c", "d"], answer: 2, explanation: "", sort_order: 0, archived: false,
});
let n = 0;
const attempt = (a: Partial<Attempt>): Attempt => ({
  id: `a${n++}`, kind: "lesson", category_id: "c1", stage_id: null, lesson_id: null, score: 5, total: 5, passed: true, first_pass: true, xp: 45,
  created_at: "2026-12-10T03:00:00Z", mylevel_synced_at: null, mylevel_result: "", ...a,
});

function data(attempts: Attempt[] = []): Data {
  return {
    categories: [cat],
    stages: [stage("s1", 1), stage("s2", 2), stage("s3", 3)],
    lessons: [lesson("l1", "s1", 1), lesson("l2", "s1", 2), lesson("l3", "s2", 1)],
    questions: [question("q1", "s1", "l1"), question("q2", "s1", "l2"), question("q3", "s1", null), question("q4", "s2", "l3")],
    attempts,
    reviews: [],
    requests: [],
  };
}

describe("levels", () => {
  it("each Level needs `base` more XP than the last", () => {
    expect(xpForLevel(1, 100)).toBe(0);
    expect(xpForLevel(2, 100)).toBe(100);
    expect(xpForLevel(3, 100)).toBe(300);
    expect(levelFromXp(0, CATEGORY_BASE)).toMatchObject({ level: 1, floor: 0, next: 100, pct: 0 });
    expect(levelFromXp(99, CATEGORY_BASE).level).toBe(1);
    expect(levelFromXp(100, CATEGORY_BASE).level).toBe(2);
    expect(levelFromXp(450, CATEGORY_BASE)).toMatchObject({ level: 3, pct: 0.5 });
    for (let xp = 0; xp < 20000; xp += 37) {
      const l = levelFromXp(xp, 150);
      expect(xp).toBeGreaterThanOrEqual(l.floor);
      expect(xp).toBeLessThan(l.next);
    }
  });

  it("gives a title per Level band", () => {
    expect(titleFor(1)).toBe("ผู้เริ่มต้น");
    expect(titleFor(4)).toBe("นักเรียนรู้");
    expect(titleFor(30)).toBe("ปราชญ์");
  });
});

describe("unlocking", () => {
  it("opens only the first lesson of the first stage at the start", () => {
    const p = computeProgress(data(), "2026-12-10");
    const [s1, s2, s3] = p.categories[0].stages;
    expect(s1.status).toBe("open");
    expect(s1.lessons.map((l) => l.status)).toEqual(["open", "locked"]);
    expect(s1.examOpen).toBe(false);
    expect(s2.status).toBe("locked");
    expect(s2.lessons[0].status).toBe("locked");
    expect(s3.status).toBe("locked");
    expect(p.categories[0].next).toMatchObject({ kind: "lesson", lesson: { id: "l1" } });
  });

  it("a failed quiz keeps the next lesson locked", () => {
    const p = computeProgress(data([attempt({ lesson_id: "l1", stage_id: "s1", score: 2, passed: false, first_pass: false, xp: 0 })]), "2026-12-10");
    expect(p.categories[0].stages[0].lessons.map((l) => l.status)).toEqual(["open", "locked"]);
    expect(p.categories[0].stages[0].lessons[0].best).toBe(40);
  });

  it("opens the exam once every lesson is done, and the next stage once the exam is passed", () => {
    const done = [attempt({ lesson_id: "l1", stage_id: "s1" }), attempt({ lesson_id: "l2", stage_id: "s1" })];
    let p = computeProgress(data(done), "2026-12-10");
    expect(p.categories[0].stages[0].examOpen).toBe(true);
    expect(p.categories[0].stages[1].status).toBe("locked");
    expect(p.categories[0].next).toMatchObject({ kind: "exam" });

    p = computeProgress(data([...done, attempt({ kind: "exam", stage_id: "s1", score: 3, total: 3, xp: 115 })]), "2026-12-10");
    const [s1, s2, s3] = p.categories[0].stages;
    expect(s1.status).toBe("passed");
    expect(s1.examOpen).toBe(false);
    expect(s2.status).toBe("open");
    expect(s2.lessons[0].status).toBe("open");
    expect(s3.status).toBe("locked");
    expect(p.categories[0].xp).toBe(45 + 45 + 115);
    expect(p.totalXp).toBe(205);
  });

  it("a lesson added later to a passed stage is open", () => {
    const d = data([attempt({ lesson_id: "l1" }), attempt({ lesson_id: "l2" }), attempt({ kind: "exam", stage_id: "s1" })]);
    d.lessons.push(lesson("l9", "s1", 9));
    const s1 = computeProgress(d, "2026-12-10").categories[0].stages[0];
    expect(s1.lessons.at(-1)!.status).toBe("open");
  });

  it("a stage with no lessons never opens its exam", () => {
    const d = data([attempt({ lesson_id: "l1" }), attempt({ lesson_id: "l2" }), attempt({ kind: "exam", stage_id: "s1" }), attempt({ lesson_id: "l3" }), attempt({ kind: "exam", stage_id: "s2" })]);
    const s3 = computeProgress(d, "2026-12-10").categories[0].stages[2];
    expect(s3.status).toBe("open");
    expect(s3.examOpen).toBe(false);
  });
});

describe("reviews and streaks", () => {
  it("lists due questions, oldest due first", () => {
    const d = data();
    d.reviews = [
      { question_id: "q2", box: 2, due_on: "2026-12-09", wrong_count: 1, right_count: 1, learned: false },
      { question_id: "q1", box: 1, due_on: "2026-12-08", wrong_count: 2, right_count: 0, learned: false },
      { question_id: "q3", box: 1, due_on: "2026-12-11", wrong_count: 1, right_count: 0, learned: false },
      { question_id: "q4", box: 5, due_on: "2026-12-01", wrong_count: 1, right_count: 5, learned: true },
    ];
    expect(dueQuestions(d, "2026-12-10").map((q) => q.id)).toEqual(["q1", "q2"]);
    const p = computeProgress(d, "2026-12-10");
    expect([p.dueReviews, p.waitingReviews, p.learnedReviews]).toEqual([2, 1, 1]);
  });

  it("counts study days in a row in Bangkok time", () => {
    const at = (iso: string) => attempt({ created_at: iso });
    // 2026-12-08 18:00Z is 2026-12-09 01:00 in Bangkok, so these are the 7th, 8th and 9th
    const list = [at("2026-12-07T05:00:00Z"), at("2026-12-08T05:00:00Z"), at("2026-12-08T18:00:00Z")];
    expect(studyStreak(list, "2026-12-09")).toEqual({ streak: 3, today: true });
    expect(studyStreak(list, "2026-12-10")).toEqual({ streak: 3, today: false });
    expect(studyStreak(list, "2026-12-11")).toEqual({ streak: 0, today: false });
    // a missed day breaks the run
    const gap = [at("2026-12-07T05:00:00Z"), at("2026-12-09T05:00:00Z")];
    expect(studyStreak(gap, "2026-12-09")).toEqual({ streak: 1, today: true });
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
  });
});

describe("quiz helpers", () => {
  it("exam takes exam_size questions from the whole stage", () => {
    const qs = examQuestions(data(), "s1");
    expect(qs).toHaveLength(3);
    expect(new Set(qs.map((q) => q.id))).toEqual(new Set(["q1", "q2", "q3"]));
  });

  it("shuffled choices keep their original index", () => {
    const q = question("q", "s1", null);
    const shown = shuffledChoices(q, () => 0.1);
    expect(shown.map((c) => c.text).sort()).toEqual(["a", "b", "c", "d"]);
    for (const c of shown) expect(q.choices[c.index]).toBe(c.text);
  });
});
