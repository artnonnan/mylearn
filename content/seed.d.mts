export type SeedQuestion = { prompt: string; choices: string[]; answer: number; explanation: string };
export type SeedLesson = { title: string; summary: string; minutes: number; body: string; questions: SeedQuestion[] };
export type SeedStage = { title: string; description: string; lessons: SeedLesson[] };
export type SeedCategory = {
  category: { slug: string; name: string; icon: string; color: string; description: string; sort_order: number };
  stages: SeedStage[];
};
export declare const SEED: SeedCategory[];
