import type { Data } from "./data";
import { titleFor } from "./levels";
import { bangkokDate, computeProgress } from "./progress";

export type ToolCtx = {
  load: () => Promise<Data>;
  rpc: (name: string, args: Record<string, unknown>) => Promise<unknown>;
  today?: () => string;
  siteUrl?: string;
};

type JsonSchema = Record<string, unknown>;

export type Tool = {
  name: string;
  title: string;
  description: string;
  inputSchema: JsonSchema;
  annotations?: Record<string, boolean>;
  run: (args: Record<string, unknown>, ctx: ToolCtx) => Promise<unknown>;
};

const questionSchema: JsonSchema = {
  type: "object",
  properties: {
    id: { type: "string", description: "Only when editing an existing question (keeps its review history)" },
    prompt: { type: "string", description: "The question, in Thai" },
    choices: { type: "array", items: { type: "string" }, minItems: 2, maxItems: 6, description: "Usually 4 choices. Don't add 'all of the above'." },
    answer: { type: "integer", minimum: 0, description: "Index (from 0) of the right choice in `choices`. Vary its position." },
    explanation: { type: "string", description: "One or two sentences on why it is right, shown after answering" },
  },
  required: ["prompt", "choices", "answer", "explanation"],
  additionalProperties: false,
};

type QuestionIn = { id?: string; prompt: string; choices: string[]; answer: number; explanation: string };

export function checkQuestions(raw: unknown, min = 1): QuestionIn[] {
  if (!Array.isArray(raw)) throw new Error("questions ต้องเป็น array");
  if (raw.length < min) throw new Error(`ต้องมีคำถามอย่างน้อย ${min} ข้อ`);
  return raw.map((r, i) => {
    const q = r as Record<string, unknown>;
    const prompt = String(q.prompt ?? "").trim();
    const choices = Array.isArray(q.choices) ? q.choices.map((c) => String(c).trim()) : [];
    const answer = Number(q.answer);
    const n = i + 1;
    if (!prompt) throw new Error(`ข้อ ${n}: ไม่มีคำถาม`);
    if (choices.length < 2 || choices.length > 6) throw new Error(`ข้อ ${n}: ต้องมี 2 ถึง 6 ตัวเลือก`);
    if (choices.some((c) => !c)) throw new Error(`ข้อ ${n}: มีตัวเลือกว่าง`);
    if (new Set(choices).size !== choices.length) throw new Error(`ข้อ ${n}: มีตัวเลือกซ้ำกัน`);
    if (!Number.isInteger(answer) || answer < 0 || answer >= choices.length) throw new Error(`ข้อ ${n}: answer ต้องเป็นเลข 0 ถึง ${choices.length - 1}`);
    return { ...(q.id ? { id: String(q.id) } : {}), prompt, choices, answer, explanation: String(q.explanation ?? "").trim() };
  });
}

function lessonLink(ctx: ToolCtx, id: string) {
  return ctx.siteUrl ? `${ctx.siteUrl.replace(/\/$/, "")}/lesson/${id}` : undefined;
}

function overview(d: Data, ctx: ToolCtx) {
  const today = ctx.today?.() ?? bangkokDate();
  const p = computeProgress(d, today);
  const toWrite: { stage_id: string; category: string; stage: string; why: string }[] = [];
  for (const c of p.categories) {
    for (const s of c.stages) {
      if (s.status === "locked") continue;
      if (s.lessons.length === 0) toWrite.push({ stage_id: s.stage.id, category: c.category.slug, stage: s.stage.title, why: "ขั้นนี้เปิดแล้วแต่ยังไม่มีบทเรียน" });
      else if (s.status === "open" && s.doneCount === s.lessons.length && s.questionCount < s.stage.exam_size)
        toWrite.push({ stage_id: s.stage.id, category: c.category.slug, stage: s.stage.title, why: `เรียนครบแล้ว แต่มีคำถามแค่ ${s.questionCount} ข้อ (สอบใช้ ${s.stage.exam_size})` });
      else if (s.status === "open" && s.lessons.length < 4 && s.lessons.length - s.doneCount <= 1)
        toWrite.push({ stage_id: s.stage.id, category: c.category.slug, stage: s.stage.title, why: `มี ${s.lessons.length} บท เหลือยังไม่เรียน ${s.lessons.length - s.doneCount} บท ควรเพิ่มบทถัดไปให้ขั้นนี้มี 3 ถึง 5 บท` });
    }
  }
  return {
    today,
    overall: { level: p.overall.level, title: titleFor(p.overall.level), xp: p.totalXp, next_level_at: p.overall.next },
    streak_days: p.streak,
    studied_today: p.studiedToday,
    reviews: { due_today: p.dueReviews, waiting: p.waitingReviews, learned: p.learnedReviews },
    categories: p.categories.map((c) => ({
      slug: c.category.slug,
      name: c.category.name,
      level: c.level.level,
      xp: c.xp,
      lessons_done: c.doneCount,
      lessons_total: c.lessonCount,
      next: c.next ? (c.next.kind === "lesson" ? { lesson: c.next.lesson.title } : { exam: c.next.stage.title }) : null,
      stages: c.stages.map((s) => ({
        id: s.stage.id,
        title: s.stage.title,
        status: s.status,
        exam: { open: s.examOpen, best_percent: s.examBest, questions: s.questionCount, size: s.stage.exam_size, pass_percent: s.stage.pass_percent },
        lessons: s.lessons.map((l) => ({ id: l.lesson.id, title: l.lesson.title, status: l.status, best_percent: l.best, questions: l.questionCount, minutes: l.lesson.minutes })),
      })),
    })),
    open_requests: d.requests.filter((r) => r.status === "open").map((r) => ({ id: r.id, text: r.text, created_at: r.created_at })),
    to_write: toWrite,
    site: ctx.siteUrl,
  };
}

export const TOOLS: Tool[] = [
  {
    name: "get_overview",
    title: "ภาพรวมการเรียน",
    description:
      "Read the owner's MyLearn courses: every category, its planned stages (locked/open/passed), lessons with status and best score, stage exams, overall and per-category Level, study streak, reviews due today, open topic requests, and `to_write`: stages that need new lessons or questions next. Call this before writing content.",
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: async (_args, ctx) => overview(await ctx.load(), ctx),
  },
  {
    name: "get_lesson",
    title: "อ่านบทเรียน",
    description: "Read one lesson in full: its markdown body and its quiz questions with answers and explanations.",
    inputSchema: { type: "object", properties: { id: { type: "string" } }, required: ["id"], additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: async (args, ctx) => {
      const d = await ctx.load();
      const lesson = d.lessons.find((l) => l.id === String(args.id));
      if (!lesson) throw new Error(`ไม่พบบทเรียน ${args.id}`);
      const stage = d.stages.find((s) => s.id === lesson.stage_id)!;
      const category = d.categories.find((c) => c.id === stage.category_id)!;
      return {
        ...lesson,
        stage: stage.title,
        category: category.slug,
        url: lessonLink(ctx, lesson.id),
        questions: d.questions
          .filter((q) => q.lesson_id === lesson.id && !q.archived)
          .map(({ id, prompt, choices, answer, explanation }) => ({ id, prompt, choices, answer, explanation })),
      };
    },
  },
  {
    name: "save_lesson",
    title: "เขียนหรือแก้บทเรียน",
    description:
      "Create a lesson in a stage (give stage_id), or edit one (give id). Write in Thai for an adult learner: 5 to 10 minutes of reading, markdown with ## headings, short paragraphs, concrete examples, and a ## สรุป list at the end. Facts must be correct and checked; name sources for studies and numbers. Give 4 to 6 multiple-choice questions with 4 choices each, one clearly right answer, varied answer positions, and an explanation each. When editing, passing `questions` replaces the quiz: keep `id` on questions you keep, questions left out are archived (never deleted).",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string", description: "Lesson id, only when editing" },
        stage_id: { type: "string", description: "Stage id from get_overview, required for a new lesson" },
        title: { type: "string" },
        summary: { type: "string", description: "One line shown in the course path" },
        body: { type: "string", description: "Markdown lesson text" },
        minutes: { type: "integer", minimum: 1, maximum: 60, description: "Honest reading time" },
        xp: { type: "integer", minimum: 0, maximum: 500, description: "XP for passing the quiz the first time (default 20, plus 5 per right answer)" },
        sort_order: { type: "integer" },
        archived: { type: "boolean", description: "Hide the lesson" },
        questions: { type: "array", items: questionSchema },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    run: async (args, ctx) => {
      const p: Record<string, unknown> = {};
      for (const k of ["id", "stage_id", "title", "summary", "body", "minutes", "xp", "sort_order", "archived"]) if (args[k] !== undefined) p[k] = args[k];
      if (!args.id) {
        if (!args.stage_id) throw new Error("บทเรียนใหม่ต้องมี stage_id");
        if (!String(args.title ?? "").trim()) throw new Error("ต้องมี title");
        if (String(args.body ?? "").trim().length < 200) throw new Error("body สั้นเกินไปสำหรับบทเรียน 5 ถึง 10 นาที");
        if (args.questions === undefined) throw new Error("บทเรียนใหม่ต้องมี questions");
      }
      if (args.questions !== undefined) p.questions = checkQuestions(args.questions, 2);
      const id = String(await ctx.rpc("save_lesson", { p }));
      const d = await ctx.load();
      const count = d.questions.filter((q) => q.lesson_id === id && !q.archived).length;
      return { id, questions: count, url: lessonLink(ctx, id) };
    },
  },
  {
    name: "save_stage",
    title: "เพิ่มหรือแก้ขั้น",
    description:
      "Add a stage to the end of a category's path (give category slug and title), or edit one (give id). A stage opens when the previous stage's exam is passed. Its exam draws `exam_size` random questions from all its lessons plus extra exam questions.",
    inputSchema: {
      type: "object",
      properties: {
        id: { type: "string" },
        category: { type: "string", description: "Category slug, for a new stage" },
        title: { type: "string" },
        description: { type: "string" },
        sort_order: { type: "integer" },
        pass_percent: { type: "integer", minimum: 1, maximum: 100, description: "Default 80" },
        exam_size: { type: "integer", minimum: 1, maximum: 50, description: "Default 10" },
        archived: { type: "boolean" },
      },
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (args, ctx) => {
      if (!args.id && (!args.category || !args.title)) throw new Error("ขั้นใหม่ต้องมี category และ title");
      return { id: String(await ctx.rpc("save_stage", { p: args })) };
    },
  },
  {
    name: "save_category",
    title: "เพิ่มหรือแก้หมวด",
    description: "Add a new category (topic area) when the owner asks for a new subject, or edit one by slug. Then add its stages with save_stage.",
    inputSchema: {
      type: "object",
      properties: {
        slug: { type: "string", description: "Lowercase a-z, 0-9 and -" },
        name: { type: "string" },
        icon: { type: "string", description: "One emoji" },
        color: { type: "string", description: "Hex color, e.g. #38bdf8" },
        description: { type: "string" },
        sort_order: { type: "integer" },
        archived: { type: "boolean" },
      },
      required: ["slug"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (args, ctx) => {
      if (!/^[a-z0-9-]+$/.test(String(args.slug))) throw new Error("slug ต้องเป็น a-z, 0-9 และ - เท่านั้น");
      return { id: String(await ctx.rpc("save_category", { p: args })) };
    },
  },
  {
    name: "add_exam_questions",
    title: "เพิ่มข้อสอบท้ายขั้น",
    description: "Add questions used only in a stage's exam (for example ones that connect several lessons). They are added, never replaced.",
    inputSchema: {
      type: "object",
      properties: { stage_id: { type: "string" }, questions: { type: "array", items: questionSchema } },
      required: ["stage_id", "questions"],
      additionalProperties: false,
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
    run: async (args, ctx) => ({ added: Number(await ctx.rpc("add_exam_questions", { p_stage: args.stage_id, p_questions: checkQuestions(args.questions) })) }),
  },
  {
    name: "get_mistakes",
    title: "ข้อที่ตอบผิดบ่อย",
    description: "List the questions the owner got wrong, most-missed first, with the right answer, the lesson, and whether it is learned now. Use it to explain weak spots or write a follow-up lesson.",
    inputSchema: { type: "object", properties: { limit: { type: "integer", minimum: 1, maximum: 50 } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: async (args, ctx) => {
      const d = await ctx.load();
      const q = new Map(d.questions.map((x) => [x.id, x]));
      const l = new Map(d.lessons.map((x) => [x.id, x]));
      return d.reviews
        .filter((r) => q.has(r.question_id))
        .sort((a, b) => b.wrong_count - a.wrong_count || a.due_on.localeCompare(b.due_on))
        .slice(0, Number(args.limit ?? 15))
        .map((r) => {
          const x = q.get(r.question_id)!;
          return {
            question: x.prompt,
            right_answer: x.choices[x.answer],
            lesson: x.lesson_id ? l.get(x.lesson_id)?.title : "(ข้อสอบท้ายขั้น)",
            wrong_times: r.wrong_count,
            learned: r.learned,
            next_review: r.learned ? null : r.due_on,
          };
        });
    },
  },
  {
    name: "list_topic_requests",
    title: "หัวข้อที่ขอไว้",
    description: "List topics the owner asked to learn (from the site). Open ones are waiting for Claude to plan stages and write lessons.",
    inputSchema: { type: "object", properties: { include_done: { type: "boolean" } }, additionalProperties: false },
    annotations: { readOnlyHint: true },
    run: async (args, ctx) => (await ctx.load()).requests.filter((r) => args.include_done || r.status === "open"),
  },
  {
    name: "resolve_topic_request",
    title: "ปิดคำขอหัวข้อ",
    description: "Mark a topic request done once its stages or lessons exist, with a short Thai note the owner will see (what was added and where).",
    inputSchema: { type: "object", properties: { id: { type: "string" }, note: { type: "string" } }, required: ["id", "note"], additionalProperties: false },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    run: async (args, ctx) => {
      await ctx.rpc("resolve_topic_request", { p_id: args.id, p_note: args.note });
      return { ok: true };
    },
  },
];

export const SERVER_INSTRUCTIONS =
  "MyLearn is the owner's own course site: Thai lessons of 5 to 10 minutes in categories (general knowledge, psychology, AI, self-development and any added later), " +
  "each a planned path of stages that unlock when the previous stage's exam is passed. Quizzes and exams are multiple choice; wrong answers come back for spaced review. " +
  "Claude writes all lessons and questions through these tools. Call get_overview first; it lists `to_write` (stages that need content next) and `open_requests`. " +
  "Write accurate, sourced, engaging Thai lessons, keep the quiz to what the lesson teaches, and tell the owner what you added. " +
  "Finished lessons and passed exams are logged into My Level by the site, so don't log them there yourself.";

export type RpcMessage = { jsonrpc: "2.0"; id?: string | number | null; method: string; params?: Record<string, unknown> };
export type RpcResponse = { jsonrpc: "2.0"; id: string | number | null; result?: unknown; error?: { code: number; message: string } };

export async function handleRpc(msg: RpcMessage, ctx: ToolCtx): Promise<RpcResponse | null> {
  const id = msg.id ?? null;
  const isNotification = msg.id === undefined;
  try {
    switch (msg.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id,
          result: {
            protocolVersion: typeof msg.params?.protocolVersion === "string" ? msg.params.protocolVersion : "2025-06-18",
            capabilities: { tools: { listChanged: false } },
            serverInfo: { name: "mylearn", title: "MyLearn", version: "0.1.0" },
            instructions: SERVER_INSTRUCTIONS,
          },
        };
      case "ping":
        return { jsonrpc: "2.0", id, result: {} };
      case "tools/list":
        return {
          jsonrpc: "2.0",
          id,
          result: { tools: TOOLS.map((t) => ({ name: t.name, title: t.title, description: t.description, inputSchema: t.inputSchema, annotations: t.annotations })) },
        };
      case "tools/call": {
        const name = String(msg.params?.name ?? "");
        const tool = TOOLS.find((t) => t.name === name);
        if (!tool) return { jsonrpc: "2.0", id, error: { code: -32602, message: `Unknown tool: ${name}` } };
        try {
          const out = await tool.run((msg.params?.arguments as Record<string, unknown>) ?? {}, ctx);
          const structured = Array.isArray(out) ? { items: out } : out;
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: JSON.stringify(out, null, 2) }], structuredContent: structured } };
        } catch (e) {
          return { jsonrpc: "2.0", id, result: { content: [{ type: "text", text: e instanceof Error ? e.message : String(e) }], isError: true } };
        }
      }
      default:
        if (isNotification) return null;
        return { jsonrpc: "2.0", id, error: { code: -32601, message: `Method not found: ${msg.method}` } };
    }
  } catch (e) {
    if (isNotification) return null;
    return { jsonrpc: "2.0", id, error: { code: -32603, message: e instanceof Error ? e.message : String(e) } };
  }
}
