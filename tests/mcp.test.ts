import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { readData } from "@/lib/data";
import { handleRpc, TOOLS, type ToolCtx } from "@/lib/mcp";
import { asOwner, migrate, ownerToken, pgReader, rpc, supabaseLikeDb } from "./pg";

let db: PGlite;
let ctx: ToolCtx;
let token: string;

async function call(name: string, args: Record<string, unknown> = {}) {
  const res = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }, ctx);
  const result = res!.result as { isError?: boolean; structuredContent: Record<string, unknown>; content: { text: string }[] };
  if (result.isError) throw new Error(result.content[0].text);
  return result.structuredContent as Record<string, any>;
}

const q = (n: number) => ({ prompt: `คำถามที่ ${n}`, choices: ["ก", "ข", "ค", "ง"], answer: n % 4, explanation: "คำอธิบายสั้น ๆ" });

beforeAll(async () => {
  db = await supabaseLikeDb();
  await migrate(db);
  token = await ownerToken(db);
  ctx = {
    load: () => asOwner(db, token, () => readData(pgReader(db))),
    rpc: (name, args) => asOwner(db, token, () => rpc(db, name, args)),
    today: () => "2026-12-14",
    siteUrl: "https://mylearn.example",
  };
});

describe("MCP protocol", () => {
  it("initializes and lists tools", async () => {
    const init = await handleRpc({ jsonrpc: "2.0", id: 0, method: "initialize", params: { protocolVersion: "2025-06-18" } }, ctx);
    expect(init!.result).toMatchObject({ serverInfo: { name: "mylearn" }, capabilities: { tools: {} } });
    const list = await handleRpc({ jsonrpc: "2.0", id: 1, method: "tools/list" }, ctx);
    const names = (list!.result as { tools: { name: string }[] }).tools.map((t) => t.name);
    expect(names).toEqual(TOOLS.map((t) => t.name));
    expect(await handleRpc({ jsonrpc: "2.0", method: "notifications/initialized" }, ctx)).toBeNull();
  });

  it("reports unknown tools", async () => {
    const res = await handleRpc({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "nope" } }, ctx);
    expect(res!.error!.code).toBe(-32602);
  });
});

describe("tools", () => {
  it("get_overview shows the planned path and what to write next", async () => {
    const o = await call("get_overview");
    expect(o.categories.map((c: any) => c.slug)).toEqual(["general", "psychology", "ai", "self-dev"]);
    const ai = o.categories.find((c: any) => c.slug === "ai");
    expect(ai.stages).toHaveLength(4);
    expect(ai.stages[0]).toMatchObject({ status: "open", exam: { questions: 10, size: 10, pass_percent: 80 } });
    expect(ai.stages[0].lessons.map((l: any) => l.status)).toEqual(["open", "open"]);
    expect(ai.stages[1].status).toBe("open");
    expect(ai.next).toEqual({ lesson: ai.stages[0].lessons[0].title });
    // every stage is open now, so each empty stage (3 per category) is listed to write
    expect(o.to_write).toHaveLength(12);
    expect(o.to_write.every((w: any) => w.why === "ขั้นนี้เปิดแล้วแต่ยังไม่มีบทเรียน")).toBe(true);
    expect(o.overall).toMatchObject({ level: 1, xp: 0, title: "ผู้เริ่มต้น" });
  });

  it("save_lesson writes a lesson with its quiz and get_lesson reads it back", async () => {
    const o = await call("get_overview");
    const stage = o.categories.find((c: any) => c.slug === "ai").stages[0];
    const body = "ย่อหน้าทดสอบ ".repeat(40) + "\n\n## สรุป\n- ข้อสรุป";
    const saved = await call("save_lesson", { stage_id: stage.id, title: "Prompt ที่ดี", summary: "สรุป", body, minutes: 7, questions: [q(1), q(2), q(3), q(4)] });
    expect(saved).toMatchObject({ questions: 4, url: `https://mylearn.example/lesson/${saved.id}` });

    const read = await call("get_lesson", { id: saved.id });
    expect(read).toMatchObject({ title: "Prompt ที่ดี", category: "ai", minutes: 7 });
    expect(read.questions).toHaveLength(4);

    const after = await call("get_overview");
    expect(after.categories.find((c: any) => c.slug === "ai").stages[0].lessons).toHaveLength(3);
  });

  it("save_lesson refuses bad input before touching the database", async () => {
    const o = await call("get_overview");
    const stage = o.categories[0].stages[0];
    await expect(call("save_lesson", { stage_id: stage.id, title: "สั้น", body: "สั้นไป", questions: [q(1), q(2)] })).rejects.toThrow(/สั้นเกินไป/);
    const long = "ก".repeat(300);
    await expect(call("save_lesson", { stage_id: stage.id, title: "x", body: long, questions: [{ ...q(1), answer: 7 }, q(2)] })).rejects.toThrow(/answer/);
    await expect(call("save_lesson", { stage_id: stage.id, title: "x", body: long, questions: [{ ...q(1), choices: ["ก", "ก", "ข"] }, q(2)] })).rejects.toThrow(/ซ้ำ/);
    await expect(call("save_lesson", { stage_id: stage.id, title: "x", body: long })).rejects.toThrow(/questions/);
  });

  it("adds a new subject: category, stages, a request resolved", async () => {
    // the owner asks from the site
    await asOwner(db, token, () => db.query("insert into topic_requests (text) values ('อยากเรียนประวัติศาสตร์ญี่ปุ่น')"));

    const reqs = (await call("list_topic_requests")) as unknown as { items: { id: string; text: string }[] };
    expect(reqs.items.map((r) => r.text)).toEqual(["อยากเรียนประวัติศาสตร์ญี่ปุ่น"]);

    await call("save_category", { slug: "japan-history", name: "ประวัติศาสตร์ญี่ปุ่น", icon: "🏯" });
    const s = await call("save_stage", { category: "japan-history", title: "ยุคโบราณ" });
    expect(s.id).toMatch(/[0-9a-f-]{36}/);
    await call("resolve_topic_request", { id: reqs.items[0].id, note: "เพิ่มหมวดประวัติศาสตร์ญี่ปุ่นแล้ว" });

    const o = await call("get_overview");
    expect(o.open_requests).toEqual([]);
    const jp = o.categories.find((c: any) => c.slug === "japan-history");
    expect(jp.stages[0].status).toBe("open");
    expect(o.to_write).toContainEqual(expect.objectContaining({ category: "japan-history", stage: "ยุคโบราณ" }));
  });

  it("get_mistakes lists wrong answers, most missed first", async () => {
    const d = await ctx.load();
    const lesson = d.lessons.find((l) => l.title.startsWith("ระบบคิดเร็ว"))!;
    const qs = d.questions.filter((x) => x.lesson_id === lesson.id);
    const wrong = (i: number) => ({ question_id: qs[i].id, chosen: (qs[i].answer + 1) % qs[i].choices.length });
    await ctx.rpc("submit_attempt", { p_kind: "lesson", p_ref: lesson.id, p_answers: [wrong(0), wrong(1)] });
    await ctx.rpc("submit_attempt", { p_kind: "lesson", p_ref: lesson.id, p_answers: [wrong(1)] });
    const out = (await call("get_mistakes", { limit: 5 })) as unknown as { items: { question: string; wrong_times: number; right_answer: string }[] };
    expect(out.items[0]).toMatchObject({ question: qs[1].prompt, wrong_times: 2, right_answer: qs[1].choices[qs[1].answer] });
    expect(out.items).toHaveLength(2);
  });
});
