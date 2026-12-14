import { beforeAll, describe, expect, it } from "vitest";
import type { PGlite } from "@electric-sql/pglite";
import { asOwner, asRole, migrate, ownerToken, rpc, setPin, supabaseLikeDb } from "./pg";
import type { SubmitResult } from "@/lib/types";

const TABLES = ["categories", "stages", "lessons", "questions", "topic_requests", "attempts", "answers", "review_items", "change_log"];

let db: PGlite;
let token: string;

const count = async (sql: string) => Number((await db.query<{ count: number }>(sql)).rows[0].count);

async function firstLesson(slug = "general") {
  const r = await db.query<{ id: string; stage_id: string }>(
    `select l.id, l.stage_id from lessons l join stages s on s.id = l.stage_id join categories c on c.id = s.category_id
     where c.slug = $1 order by s.sort_order, l.sort_order limit 1`,
    [slug],
  );
  return r.rows[0];
}

async function questionsOf(lessonId: string) {
  return (await db.query<{ id: string; answer: number }>("select id, answer from questions where lesson_id = $1 order by sort_order", [lessonId])).rows;
}

beforeAll(async () => {
  db = await supabaseLikeDb();
  await migrate(db);
  token = await ownerToken(db);
});

describe("migrations", () => {
  it("seed the 4 starting categories with a planned path and lessons", async () => {
    expect(await count("select count(*) from categories")).toBe(4);
    expect(await count("select count(*) from stages")).toBe(16);
    expect(await count("select count(*) from lessons")).toBe(8);
    expect(await count("select count(*) from questions")).toBe(40);
  });

  it("run again without changing anything", async () => {
    expect(await migrate(db)).toEqual([]);
  });
});

describe("owner-only lock", () => {
  it("a visitor without a session reads nothing", async () => {
    await asRole(db, "anon", null, async () => {
      for (const t of TABLES) expect(await count(`select count(*) from ${t}`), t).toBe(0);
      expect((await db.query<{ e: boolean }>("select public.is_editor() as e")).rows[0].e).toBe(false);
    });
  });

  it("a visitor cannot write or grade", async () => {
    await asRole(db, "anon", null, async () => {
      await expect(db.query("insert into topic_requests (text) values ('x')")).rejects.toThrow();
      await expect(rpc(db, "save_category", { p: { slug: "x", name: "x" } })).rejects.toThrow(/เข้าสู่ระบบ/);
      await expect(rpc(db, "submit_attempt", { p_kind: "review", p_ref: null, p_answers: [{ question_id: "00000000-0000-0000-0000-000000000000", chosen: 0 }] })).rejects.toThrow(/เข้าสู่ระบบ/);
      await expect(rpc(db, "claim_mylevel_sync", { p_limit: 5 })).rejects.toThrow(/เข้าสู่ระบบ/);
    });
  });

  it("a visitor cannot touch attempts directly, even signed in", async () => {
    await asOwner(db, token, async () => {
      await expect(db.query("insert into attempts (kind, score, total, passed) values ('review', 1, 1, true)")).rejects.toThrow();
      await expect(db.query("update attempts set xp = 9999")).rejects.toThrow();
    });
  });

  it("a visitor cannot call private functions", async () => {
    await asRole(db, "anon", null, async () => {
      await expect(db.query("select private.set_pin('1111')")).rejects.toThrow();
    });
  });

  it("the owner reads everything after signing in", async () => {
    await asOwner(db, token, async () => {
      expect(await count("select count(*) from lessons")).toBe(8);
      expect(await count("select count(*) from questions")).toBe(40);
    });
  });
});

describe("PIN", () => {
  it("must be 4-12 digits", async () => {
    await expect(setPin(db, "12")).rejects.toThrow(/4-12/);
    await expect(setPin(db, "abcd")).rejects.toThrow(/4-12/);
  });

  it("login fails before a PIN is set", async () => {
    const fresh = await supabaseLikeDb();
    await migrate(fresh);
    const out = await asRole(fresh, "anon", null, () => rpc<{ ok: boolean; error: string }>(fresh, "login_owner", { p_pin: "1234", p_remember: true }));
    expect(out.ok).toBe(false);
    expect(out.error).toMatch(/ยังไม่ได้ตั้ง PIN/);
    expect(await asRole(fresh, "anon", null, () => rpc<boolean>(fresh, "pin_is_set"))).toBe(false);
  });

  it("the first PIN can be claimed only inside the window and only once", async () => {
    const fresh = await supabaseLikeDb();
    await migrate(fresh);
    const claim = (pin: string) => asRole(fresh, "anon", null, () => rpc<{ ok: boolean; error?: string }>(fresh, "claim_first_pin", { p_pin: pin }));

    expect((await claim("1234")).ok).toBe(false); // no window opened
    await fresh.query("update private.edit_pin set first_pin_until = now() - interval '1 minute' where id = 1");
    expect((await claim("1234")).ok).toBe(false); // window closed

    await fresh.query("update private.edit_pin set first_pin_until = now() + interval '1 hour' where id = 1");
    await expect(claim("12")).rejects.toThrow(/4-12/);
    expect((await claim("2468")).ok).toBe(true);
    expect(await asRole(fresh, "anon", null, () => rpc<boolean>(fresh, "pin_is_set"))).toBe(true);
    expect((await fresh.query<{ u: string | null }>("select first_pin_until as u from private.edit_pin")).rows[0].u).toBeNull();

    const again = await claim("1357");
    expect(again).toMatchObject({ ok: false });
    const login = await asRole(fresh, "anon", null, () => rpc<{ ok: boolean }>(fresh, "login_owner", { p_pin: "2468", p_remember: false }));
    expect(login.ok).toBe(true);
  });

  it("wrong PIN is refused and limited per IP", async () => {
    const fresh = await supabaseLikeDb();
    await migrate(fresh);
    await setPin(fresh, "5555");
    for (let i = 0; i < 5; i++) {
      const out = await asRole(fresh, "anon", null, () => rpc<{ ok: boolean; error: string }>(fresh, "login_owner", { p_pin: "0000", p_remember: false }));
      expect(out.error).toMatch(/ไม่ถูกต้อง/);
    }
    const blocked = await asRole(fresh, "anon", null, () => rpc<{ ok: boolean; error: string }>(fresh, "login_owner", { p_pin: "5555", p_remember: false }));
    expect(blocked.ok).toBe(false);
    expect(blocked.error).toMatch(/15 นาที/);
  });

  it("changing the PIN signs everyone out", async () => {
    const fresh = await supabaseLikeDb();
    await migrate(fresh);
    const t = await ownerToken(fresh, "1357");
    expect(await asOwner(fresh, t, () => rpc<string>(fresh, "check_edit_session"))).toBe("owner");
    await setPin(fresh, "2468");
    expect(await asOwner(fresh, t, () => rpc<string | null>(fresh, "check_edit_session"))).toBeNull();
  });

  it("a session that is not remembered lasts 12 hours", async () => {
    const fresh = await supabaseLikeDb();
    await migrate(fresh);
    await setPin(fresh, "8642");
    const out = await asRole(fresh, "anon", null, () => rpc<{ ok: boolean; token: string }>(fresh, "login_owner", { p_pin: "8642", p_remember: false }));
    const hours = Number((await fresh.query<{ h: number }>("select extract(epoch from expires_at - now()) / 3600 as h from private.edit_sessions")).rows[0].h);
    expect(out.ok).toBe(true);
    expect(hours).toBeGreaterThan(11.9);
    expect(hours).toBeLessThanOrEqual(12);
  });
});

describe("lessons and quizzes", () => {
  it("grades a lesson quiz, gives XP once, and sends wrong answers to review", async () => {
    const lesson = await firstLesson("psychology");
    const qs = await questionsOf(lesson.id);
    const lessonXp = Number((await db.query<{ xp: number }>("select xp from lessons where id = $1", [lesson.id])).rows[0].xp);

    // 3 of 5 right = 60%: not passed (needs 70%)
    const fail = await asOwner(db, token, () =>
      rpc<SubmitResult>(db, "submit_attempt", {
        p_kind: "lesson",
        p_ref: lesson.id,
        p_answers: qs.map((q, i) => ({ question_id: q.id, chosen: i < 3 ? q.answer : (q.answer + 1) % 4 })),
      }),
    );
    expect(fail).toMatchObject({ score: 3, total: 5, passed: false, first_pass: false, xp: 0, need_percent: 70 });
    expect(fail.results.filter((r) => !r.correct)).toHaveLength(2);

    const due = await db.query<{ box: number; wrong_count: number; due_on: string }>(
      "select box, wrong_count, (due_on - (now() at time zone 'Asia/Bangkok')::date) as days from review_items where question_id = any($1)",
      [qs.slice(3).map((q) => q.id)],
    );
    expect(due.rows).toHaveLength(2);
    expect(due.rows.every((r) => r.box === 1 && r.wrong_count === 1)).toBe(true);

    // all right: passed, first pass, XP = lesson xp + 5 per right answer
    const pass = await asOwner(db, token, () =>
      rpc<SubmitResult>(db, "submit_attempt", { p_kind: "lesson", p_ref: lesson.id, p_answers: qs.map((q) => ({ question_id: q.id, chosen: q.answer })) }),
    );
    expect(pass).toMatchObject({ score: 5, total: 5, passed: true, first_pass: true, xp: lessonXp + 25 });

    // passing again gives no more XP
    const again = await asOwner(db, token, () =>
      rpc<SubmitResult>(db, "submit_attempt", { p_kind: "lesson", p_ref: lesson.id, p_answers: qs.map((q) => ({ question_id: q.id, chosen: q.answer })) }),
    );
    expect(again).toMatchObject({ passed: true, first_pass: false, xp: 0 });

    // a right answer outside review does not clear the review item
    expect(await count(`select count(*) from review_items where not learned and question_id in ('${qs[3].id}', '${qs[4].id}')`)).toBe(2);
  });

  it("refuses questions from another lesson", async () => {
    const a = await firstLesson("general");
    const b = await firstLesson("ai");
    const qb = await questionsOf(b.id);
    await asOwner(db, token, async () => {
      await expect(rpc(db, "submit_attempt", { p_kind: "lesson", p_ref: a.id, p_answers: [{ question_id: qb[0].id, chosen: 0 }] })).rejects.toThrow(/ไม่ได้อยู่ในบทเรียนนี้/);
    });
  });

  it("moves review items up the boxes and marks them learned", async () => {
    const lesson = await firstLesson("ai");
    const [q] = await questionsOf(lesson.id);
    const wrong = (q.answer + 1) % 4;
    await asOwner(db, token, () => rpc(db, "submit_attempt", { p_kind: "lesson", p_ref: lesson.id, p_answers: [{ question_id: q.id, chosen: wrong }] }));

    const state = async () =>
      (await db.query<{ box: number; learned: boolean; days: number }>(
        "select box, learned, (due_on - (now() at time zone 'Asia/Bangkok')::date) as days from review_items where question_id = $1",
        [q.id],
      )).rows[0];
    expect(await state()).toMatchObject({ box: 1, learned: false, days: 1 });

    // not due yet: a right answer in review changes nothing and earns nothing
    const early = await asOwner(db, token, () => rpc<SubmitResult>(db, "submit_attempt", { p_kind: "review", p_ref: null, p_answers: [{ question_id: q.id, chosen: q.answer }] }));
    expect(early.xp).toBe(0);
    expect(await state()).toMatchObject({ box: 1 });

    const expected = [
      { box: 2, days: 2 },
      { box: 3, days: 4 },
      { box: 4, days: 7 },
      { box: 5, days: 15 },
    ];
    for (const step of expected) {
      await db.query("update review_items set due_on = (now() at time zone 'Asia/Bangkok')::date where question_id = $1", [q.id]);
      const r = await asOwner(db, token, () => rpc<SubmitResult>(db, "submit_attempt", { p_kind: "review", p_ref: null, p_answers: [{ question_id: q.id, chosen: q.answer }] }));
      expect(r.xp).toBe(2);
      expect(await state()).toMatchObject({ ...step, learned: false });
    }
    await db.query("update review_items set due_on = (now() at time zone 'Asia/Bangkok')::date where question_id = $1", [q.id]);
    await asOwner(db, token, () => rpc(db, "submit_attempt", { p_kind: "review", p_ref: null, p_answers: [{ question_id: q.id, chosen: q.answer }] }));
    expect((await state()).learned).toBe(true);

    // wrong again later: back to box 1
    await asOwner(db, token, () => rpc(db, "submit_attempt", { p_kind: "review", p_ref: null, p_answers: [{ question_id: q.id, chosen: wrong }] }));
    expect(await state()).toMatchObject({ box: 1, learned: false, days: 1 });
  });

  it("passes a stage exam at the stage's pass mark and gives 100 XP + 5 per right answer", async () => {
    const lesson = await firstLesson("self-dev");
    const qs = (await db.query<{ id: string; answer: number }>("select id, answer from questions where stage_id = $1", [lesson.stage_id])).rows;
    expect(qs).toHaveLength(10);
    const seven = await asOwner(db, token, () =>
      rpc<SubmitResult>(db, "submit_attempt", { p_kind: "exam", p_ref: lesson.stage_id, p_answers: qs.map((q, i) => ({ question_id: q.id, chosen: i < 7 ? q.answer : (q.answer + 1) % 4 })) }),
    );
    expect(seven).toMatchObject({ score: 7, total: 10, passed: false, need_percent: 80 });
    const eight = await asOwner(db, token, () =>
      rpc<SubmitResult>(db, "submit_attempt", { p_kind: "exam", p_ref: lesson.stage_id, p_answers: qs.map((q, i) => ({ question_id: q.id, chosen: i < 8 ? q.answer : (q.answer + 1) % 4 })) }),
    );
    expect(eight).toMatchObject({ score: 8, passed: true, first_pass: true, xp: 140 });
  });
});

describe("writing content", () => {
  it("adds and edits a lesson; questions left out are archived, not deleted", async () => {
    const stage = (await db.query<{ id: string }>("select s.id from stages s join categories c on c.id = s.category_id where c.slug = 'ai' and s.sort_order = 20")).rows[0].id;
    const q = (n: number) => ({ prompt: `คำถาม ${n}`, choices: ["ก", "ข", "ค", "ง"], answer: n % 4, explanation: "เพราะ" });
    const id = await asOwner(db, token, () =>
      rpc<string>(db, "save_lesson", { p: { stage_id: stage, title: "บททดสอบ", body: "เนื้อหา", minutes: 6, questions: [q(1), q(2), q(3)] } }),
    );
    const before = (await db.query<{ id: string }>("select id from questions where lesson_id = $1 order by sort_order", [id])).rows;
    expect(before).toHaveLength(3);

    await asOwner(db, token, () =>
      rpc(db, "save_lesson", { p: { id, title: "บททดสอบ (แก้)", questions: [{ ...q(9), id: before[0].id }, q(4)] } }),
    );
    const after = (await db.query<{ prompt: string; archived: boolean }>("select prompt, archived from questions where lesson_id = $1 order by archived, sort_order", [id])).rows;
    expect(after.filter((r) => !r.archived).map((r) => r.prompt)).toEqual(["คำถาม 9", "คำถาม 4"]);
    expect(after.filter((r) => r.archived)).toHaveLength(2);
    expect((await db.query<{ title: string }>("select title from lessons where id = $1", [id])).rows[0].title).toBe("บททดสอบ (แก้)");

    const log = await db.query<{ actor: string }>("select actor from change_log where table_name = 'lessons' and row_id = $1 order by id", [id]);
    expect(log.rows.map((r) => r.actor)).toEqual(["owner", "owner"]);
  });

  it("rejects a question whose answer is out of range", async () => {
    const stage = (await db.query<{ id: string }>("select id from stages limit 1")).rows[0].id;
    await asOwner(db, token, async () => {
      await expect(rpc(db, "add_exam_questions", { p_stage: stage, p_questions: [{ prompt: "x", choices: ["a", "b"], answer: 2 }] })).rejects.toThrow();
    });
  });

  it("adds a category and a stage at the end of its path", async () => {
    await asOwner(db, token, async () => {
      await rpc(db, "save_category", { p: { slug: "history", name: "ประวัติศาสตร์", icon: "🏛️" } });
      await rpc(db, "save_stage", { p: { category: "history", title: "ขั้นแรก" } });
      await rpc(db, "save_stage", { p: { category: "history", title: "ขั้นสอง" } });
    });
    const rows = (await db.query<{ title: string; sort_order: number }>(
      "select s.title, s.sort_order from stages s join categories c on c.id = s.category_id where c.slug = 'history' order by s.sort_order",
    )).rows;
    expect(rows.map((r) => r.title)).toEqual(["ขั้นแรก", "ขั้นสอง"]);
    expect(rows[1].sort_order).toBeGreaterThan(rows[0].sort_order);
  });
});

describe("My Level outbox", () => {
  it("claims each first pass once, and retries failures", async () => {
    const claimed = await asOwner(db, token, () => rpc<{ id: string; kind: string; title: string; minutes: number }[]>(db, "claim_mylevel_sync", { p_limit: 50 }));
    // first passes so far: psychology lesson 1, self-dev stage exam
    expect(claimed.map((c) => c.kind).sort()).toEqual(["exam", "lesson"]);
    expect(claimed.find((c) => c.kind === "exam")!.title).toMatch(/^สอบท้ายขั้น: /);
    expect(claimed.find((c) => c.kind === "lesson")!.minutes).toBeGreaterThan(0);

    expect(await asOwner(db, token, () => rpc<unknown[]>(db, "claim_mylevel_sync", { p_limit: 50 }))).toHaveLength(0);

    const lesson = claimed.find((c) => c.kind === "lesson")!;
    const exam = claimed.find((c) => c.kind === "exam")!;
    await asOwner(db, token, async () => {
      await rpc(db, "finish_mylevel_sync", { p_id: lesson.id, p_ok: true, p_result: "ok" });
      await rpc(db, "finish_mylevel_sync", { p_id: exam.id, p_ok: false, p_result: "error: down" });
    });
    const retry = await asOwner(db, token, () => rpc<{ id: string }[]>(db, "claim_mylevel_sync", { p_limit: 50 }));
    expect(retry.map((r) => r.id)).toEqual([exam.id]);
  });
});
