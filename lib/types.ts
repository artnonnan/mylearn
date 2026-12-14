export type Category = {
  id: string;
  slug: string;
  name: string;
  icon: string;
  color: string;
  description: string;
  sort_order: number;
  archived: boolean;
};

export type Stage = {
  id: string;
  category_id: string;
  title: string;
  description: string;
  sort_order: number;
  pass_percent: number;
  exam_size: number;
  archived: boolean;
};

export type Lesson = {
  id: string;
  stage_id: string;
  title: string;
  summary: string;
  body: string;
  minutes: number;
  xp: number;
  sort_order: number;
  archived: boolean;
  updated_at: string;
};

export type Question = {
  id: string;
  stage_id: string;
  lesson_id: string | null;
  prompt: string;
  choices: string[];
  answer: number;
  explanation: string;
  sort_order: number;
  archived: boolean;
};

export type AttemptKind = "lesson" | "exam" | "review";

export type Attempt = {
  id: string;
  kind: AttemptKind;
  category_id: string | null;
  stage_id: string | null;
  lesson_id: string | null;
  score: number;
  total: number;
  passed: boolean;
  first_pass: boolean;
  xp: number;
  created_at: string;
  mylevel_synced_at: string | null;
  mylevel_result: string;
};

export type ReviewItem = {
  question_id: string;
  box: number;
  due_on: string;
  wrong_count: number;
  right_count: number;
  learned: boolean;
};

export type TopicRequest = {
  id: string;
  text: string;
  status: "open" | "done";
  note: string;
  created_at: string;
  resolved_at: string | null;
};

export type AnswerResult = {
  question_id: string;
  chosen: number;
  answer: number;
  correct: boolean;
  explanation: string;
};

export type SubmitResult = {
  attempt_id: string;
  kind: AttemptKind;
  score: number;
  total: number;
  passed: boolean;
  need_percent: number;
  first_pass: boolean;
  xp: number;
  results: AnswerResult[];
};
