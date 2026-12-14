import type { SupabaseClient } from "@supabase/supabase-js";
import type { Attempt, Category, Lesson, Question, ReviewItem, Stage, TopicRequest } from "./types";

export type Data = {
  categories: Category[];
  stages: Stage[];
  lessons: Lesson[];
  questions: Question[];
  attempts: Attempt[];
  reviews: ReviewItem[];
  requests: TopicRequest[];
};

/** Reads `columns` of `table`, sorted by `order` (an SQL order-by list). */
export type TableReader = (table: string, columns: string, order: string) => Promise<Record<string, unknown>[]>;

const str = (v: unknown) => (v instanceof Date ? v.toISOString() : v == null ? "" : String(v));
const day = (v: unknown) => str(v).slice(0, 10);
const num = (v: unknown) => Number(v ?? 0);

export async function readData(read: TableReader): Promise<Data> {
  const [categories, stages, lessons, questions, attempts, reviews, requests] = await Promise.all([
    read("categories", "*", "sort_order, created_at"),
    read("stages", "*", "sort_order, created_at"),
    read("lessons", "*", "sort_order, created_at"),
    read("questions", "*", "sort_order, created_at"),
    read(
      "attempts",
      "id, kind, category_id, stage_id, lesson_id, score, total, passed, first_pass, xp, created_at, mylevel_synced_at, mylevel_result",
      "created_at,id",
    ),
    read("review_items", "question_id, box, due_on, wrong_count, right_count, learned", "due_on"),
    read("topic_requests", "*", "created_at"),
  ]);
  return {
    categories: categories as Category[],
    stages: stages.map((s) => ({ ...s, pass_percent: num(s.pass_percent), exam_size: num(s.exam_size) })) as Stage[],
    lessons: lessons.map((l) => ({ ...l, minutes: num(l.minutes), xp: num(l.xp), updated_at: str(l.updated_at) })) as Lesson[],
    questions: questions.map((q) => ({
      ...q,
      choices: typeof q.choices === "string" ? JSON.parse(q.choices) : q.choices,
      answer: num(q.answer),
    })) as Question[],
    attempts: attempts.map((a) => ({
      ...a,
      score: num(a.score),
      total: num(a.total),
      xp: num(a.xp),
      created_at: str(a.created_at),
      mylevel_synced_at: a.mylevel_synced_at == null ? null : str(a.mylevel_synced_at),
    })) as Attempt[],
    reviews: reviews.map((r) => ({ ...r, due_on: day(r.due_on), box: num(r.box) })) as ReviewItem[],
    requests: requests.map((r) => ({ ...r, created_at: str(r.created_at), resolved_at: r.resolved_at == null ? null : str(r.resolved_at) })) as TopicRequest[],
  };
}

export function supabaseReader(client: SupabaseClient): TableReader {
  const PAGE = 1000; // Supabase returns at most 1000 rows per request
  return async (table, columns, order) => {
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; ; from += PAGE) {
      let query = client.from(table).select(columns);
      for (const col of order.split(",").map((c) => c.trim())) query = query.order(col, { ascending: true });
      const { data, error } = await query.range(from, from + PAGE - 1);
      if (error) throw new Error(error.message);
      rows.push(...((data ?? []) as unknown as Record<string, unknown>[]));
      if (!data || data.length < PAGE) return rows;
    }
  };
}

export function fetchData(client: SupabaseClient): Promise<Data> {
  return readData(supabaseReader(client));
}
