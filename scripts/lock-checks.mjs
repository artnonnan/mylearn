// Checks that a stranger (the "anon" role with no login token) gets nothing from the database
// and can change nothing. Shared by scripts/verify-lock.mjs (production, run by CI) and
// tests/lock-checks.test.ts (PGlite). `query(sql)` must return { rows }.
// All stranger checks run inside a transaction that is rolled back.

export const PERSONAL_TABLES = [
  "categories", "stages", "lessons", "questions", "topic_requests",
  "attempts", "answers", "review_items", "change_log",
];

const count = async (query, sql) => Number((await query(sql)).rows[0].count);

export async function lockChecks(query) {
  const results = [];
  const check = (ok, label) => results.push({ ok, label });

  const applied = await query("select count(*) from _migrations where name = '001_init.sql'");
  check(Number(applied.rows[0].count) === 1, "migration 001_init.sql is recorded as applied");

  const kept = {};
  for (const t of PERSONAL_TABLES) kept[t] = await count(query, `select count(*) from public.${t}`);

  const refused = async (sql, label) => {
    await query("savepoint s");
    try {
      await query(sql);
      check(false, label);
    } catch {
      check(true, label);
    }
    await query("rollback to savepoint s");
  };

  await query("begin");
  try {
    await query("set local role anon");
    await query("select set_config('request.headers', '{}', true)");
    for (const t of PERSONAL_TABLES) {
      check((await count(query, `select count(*) from public.${t}`)) === 0, `visitor reads 0 rows from ${t}`);
    }
    const editor = (await query("select public.is_editor() as e")).rows[0].e;
    check(editor === false, "visitor is not an editor");
    await refused("insert into public.topic_requests (text) values ('x')", "visitor cannot add a topic request");
    await refused("select public.submit_attempt('review', null, '[{\"question_id\":\"00000000-0000-0000-0000-000000000000\",\"chosen\":0}]'::jsonb)", "visitor cannot submit answers");
    await refused("select public.save_lesson('{\"title\":\"x\"}'::jsonb)", "visitor cannot write lessons");
    await refused("select * from public.claim_mylevel_sync(1)", "visitor cannot read the My Level outbox");
    await refused("select private.set_pin('1234')", "visitor cannot set the PIN");
  } finally {
    await query("rollback");
  }
  return { results, kept };
}
