import type { Data } from "./data";
import { CATEGORY_BASE, OVERALL_BASE, levelFromXp, type LevelInfo } from "./levels";
import type { Attempt, Category, Lesson, Question, Stage } from "./types";

export type LessonStatus = "locked" | "open" | "done";
export type StageStatus = "locked" | "open" | "passed";

export type LessonView = {
  lesson: Lesson;
  status: LessonStatus;
  best: number | null; // best score in percent
  questionCount: number;
};

export type StageView = {
  stage: Stage;
  index: number;
  status: StageStatus;
  lessons: LessonView[];
  /** every lesson done, the stage has questions and it isn't passed yet */
  examOpen: boolean;
  examBest: number | null;
  questionCount: number;
  doneCount: number;
};

export type CategoryView = {
  category: Category;
  xp: number;
  level: LevelInfo;
  stages: StageView[];
  lessonCount: number;
  doneCount: number;
  next: { kind: "lesson"; lesson: Lesson } | { kind: "exam"; stage: Stage } | null;
};

export type Progress = {
  categories: CategoryView[];
  overall: LevelInfo;
  totalXp: number;
  dueReviews: number;
  learnedReviews: number;
  waitingReviews: number;
  streak: number;
  studiedToday: boolean;
  lessonById: Map<string, Lesson>;
  stageById: Map<string, Stage>;
  categoryById: Map<string, Category>;
  questionById: Map<string, Question>;
};

const pct = (a: Attempt) => (a.total ? Math.round((a.score * 100) / a.total) : 0);

export function bangkokDate(d: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Bangkok", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
}

export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Days in a row (ending today, or yesterday if nothing yet today) with at least one attempt. */
export function studyStreak(attempts: Attempt[], today: string): { streak: number; today: boolean } {
  const days = new Set(attempts.map((a) => bangkokDate(new Date(a.created_at))));
  const studiedToday = days.has(today);
  let cursor = studiedToday ? today : addDays(today, -1);
  let streak = 0;
  while (days.has(cursor)) {
    streak++;
    cursor = addDays(cursor, -1);
  }
  return { streak, today: studiedToday };
}

export function computeProgress(d: Data, today: string = bangkokDate()): Progress {
  const lessonById = new Map(d.lessons.map((l) => [l.id, l]));
  const stageById = new Map(d.stages.map((s) => [s.id, s]));
  const categoryById = new Map(d.categories.map((c) => [c.id, c]));
  const questionById = new Map(d.questions.map((q) => [q.id, q]));

  const bestLesson = new Map<string, number>();
  const passedLesson = new Set<string>();
  const bestExam = new Map<string, number>();
  const passedStage = new Set<string>();
  const xpByCategory = new Map<string, number>();
  let totalXp = 0;
  for (const a of d.attempts) {
    totalXp += a.xp;
    if (a.category_id) xpByCategory.set(a.category_id, (xpByCategory.get(a.category_id) ?? 0) + a.xp);
    if (a.kind === "lesson" && a.lesson_id) {
      bestLesson.set(a.lesson_id, Math.max(bestLesson.get(a.lesson_id) ?? 0, pct(a)));
      if (a.passed) passedLesson.add(a.lesson_id);
    }
    if (a.kind === "exam" && a.stage_id) {
      bestExam.set(a.stage_id, Math.max(bestExam.get(a.stage_id) ?? 0, pct(a)));
      if (a.passed) passedStage.add(a.stage_id);
    }
  }

  const activeQuestions = d.questions.filter((q) => !q.archived);
  const categories: CategoryView[] = d.categories
    .filter((c) => !c.archived)
    .map((category) => {
      const stages = d.stages.filter((s) => s.category_id === category.id && !s.archived);
      let previousPassed = true;
      const views: StageView[] = stages.map((stage, index) => {
        const lessons = d.lessons.filter((l) => l.stage_id === stage.id && !l.archived);
        const stagePassed = passedStage.has(stage.id);
        const status: StageStatus = stagePassed ? "passed" : previousPassed ? "open" : "locked";
        let previousDone = true;
        const lessonViews: LessonView[] = lessons.map((lesson) => {
          const done = passedLesson.has(lesson.id);
          const st: LessonStatus = done ? "done" : status === "locked" ? "locked" : status === "passed" || previousDone ? "open" : "locked";
          previousDone = done;
          return {
            lesson,
            status: st,
            best: bestLesson.get(lesson.id) ?? null,
            questionCount: activeQuestions.filter((q) => q.lesson_id === lesson.id).length,
          };
        });
        const doneCount = lessonViews.filter((l) => l.status === "done").length;
        const questionCount = activeQuestions.filter((q) => q.stage_id === stage.id).length;
        const examOpen = status === "open" && lessons.length > 0 && doneCount === lessons.length && questionCount > 0;
        previousPassed = stagePassed;
        return { stage, index, status, lessons: lessonViews, examOpen, examBest: bestExam.get(stage.id) ?? null, questionCount, doneCount };
      });

      let next: CategoryView["next"] = null;
      for (const v of views) {
        if (v.status === "locked") break;
        const open = v.lessons.find((l) => l.status === "open");
        if (open) {
          next = { kind: "lesson", lesson: open.lesson };
          break;
        }
        if (v.examOpen) {
          next = { kind: "exam", stage: v.stage };
          break;
        }
      }

      const xp = xpByCategory.get(category.id) ?? 0;
      return {
        category,
        xp,
        level: levelFromXp(xp, CATEGORY_BASE),
        stages: views,
        lessonCount: views.reduce((n, v) => n + v.lessons.length, 0),
        doneCount: views.reduce((n, v) => n + v.doneCount, 0),
        next,
      };
    });

  const live = d.reviews.filter((r) => questionById.get(r.question_id) && !questionById.get(r.question_id)!.archived);
  const { streak, today: studiedToday } = studyStreak(d.attempts, today);
  return {
    categories,
    overall: levelFromXp(totalXp, OVERALL_BASE),
    totalXp,
    dueReviews: live.filter((r) => !r.learned && r.due_on <= today).length,
    waitingReviews: live.filter((r) => !r.learned && r.due_on > today).length,
    learnedReviews: live.filter((r) => r.learned).length,
    streak,
    studiedToday,
    lessonById,
    stageById,
    categoryById,
    questionById,
  };
}

/** Questions due for review today, oldest due first. */
export function dueQuestions(d: Data, today: string = bangkokDate(), limit = 20): Question[] {
  const byId = new Map(d.questions.map((q) => [q.id, q]));
  return d.reviews
    .filter((r) => !r.learned && r.due_on <= today)
    .sort((a, b) => a.due_on.localeCompare(b.due_on) || a.box - b.box)
    .map((r) => byId.get(r.question_id))
    .filter((q): q is Question => !!q && !q.archived)
    .slice(0, limit);
}

/** Picks a random set of the stage's questions for its exam. */
export function examQuestions(d: Data, stageId: string, random: () => number = Math.random): Question[] {
  const stage = d.stages.find((s) => s.id === stageId);
  if (!stage) return [];
  const pool = d.questions.filter((q) => q.stage_id === stageId && !q.archived);
  return shuffle(pool, random).slice(0, Math.min(stage.exam_size, pool.length));
}

export function shuffle<T>(items: T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Shows choices in a random order but remembers each one's original index (the one that is graded). */
export function shuffledChoices(q: Question, random: () => number = Math.random): { text: string; index: number }[] {
  return shuffle(
    q.choices.map((text, index) => ({ text, index })),
    random,
  );
}
