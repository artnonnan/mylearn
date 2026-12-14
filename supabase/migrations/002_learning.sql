-- Grading, XP, spaced review, content writing (used by the site and the MCP server),
-- and the outbox that sends finished lessons and passed exams to My Level.

create or replace function private.review_interval(p_box int) returns int
language sql immutable as $$
  select case p_box when 1 then 1 when 2 then 2 when 3 then 4 when 4 then 7 else 15 end
$$;

-- p_kind: 'lesson' (p_ref = lesson id), 'exam' (p_ref = stage id), 'review' (p_ref null)
-- p_answers: [{"question_id": "...", "chosen": 0}, ...]
create or replace function public.submit_attempt(p_kind text, p_ref uuid, p_answers jsonb) returns jsonb
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  v_today date := private.today();
  v_lesson lessons;
  v_stage stages;
  v_category uuid;
  v_need int;
  v_score int := 0;
  v_total int := 0;
  v_passed boolean;
  v_first boolean := false;
  v_xp int := 0;
  v_attempt uuid := gen_random_uuid();
  v_results jsonb := '[]'::jsonb;
  v_item review_items;
  v_seen uuid[] := '{}';
  a jsonb;
  q questions;
  v_chosen int;
  v_correct boolean;
  v_due boolean;
begin
  perform private.require_editor();
  if p_kind not in ('lesson', 'exam', 'review') then
    raise exception 'kind ต้องเป็น lesson, exam หรือ review';
  end if;
  if jsonb_typeof(p_answers) <> 'array' or jsonb_array_length(p_answers) = 0 then
    raise exception 'ต้องมีคำตอบอย่างน้อย 1 ข้อ';
  end if;

  if p_kind = 'lesson' then
    select * into v_lesson from lessons where id = p_ref and not archived;
    if v_lesson.id is null then raise exception 'ไม่พบบทเรียน'; end if;
    select * into v_stage from stages where id = v_lesson.stage_id;
    v_need := 70;
  elsif p_kind = 'exam' then
    select * into v_stage from stages where id = p_ref and not archived;
    if v_stage.id is null then raise exception 'ไม่พบขั้น'; end if;
    v_need := v_stage.pass_percent;
  else
    v_need := 0;
  end if;
  v_category := v_stage.category_id;

  insert into attempts (id, kind, category_id, stage_id, lesson_id, score, total, passed)
  values (v_attempt, p_kind, v_category, v_stage.id, v_lesson.id, 0, 0, false);

  for a in select * from jsonb_array_elements(p_answers) loop
    select * into q from questions where id = (a ->> 'question_id')::uuid;
    if q.id is null then raise exception 'ไม่พบคำถาม %', a ->> 'question_id'; end if;
    if q.id = any (v_seen) then continue; end if;
    v_seen := v_seen || q.id;
    if p_kind = 'lesson' and q.lesson_id is distinct from v_lesson.id then
      raise exception 'คำถาม % ไม่ได้อยู่ในบทเรียนนี้', q.id;
    end if;
    if p_kind = 'exam' and q.stage_id <> v_stage.id then
      raise exception 'คำถาม % ไม่ได้อยู่ในขั้นนี้', q.id;
    end if;

    v_chosen := coalesce((a ->> 'chosen')::int, -1);
    v_correct := v_chosen = q.answer;
    v_total := v_total + 1;
    if v_correct then v_score := v_score + 1; end if;
    insert into answers (attempt_id, question_id, chosen, correct) values (v_attempt, q.id, v_chosen, v_correct);

    select * into v_item from review_items where question_id = q.id;
    v_due := v_item.question_id is not null and not v_item.learned and v_item.due_on <= v_today;
    if not v_correct then
      insert into review_items (question_id, box, due_on, wrong_count, last_seen)
      values (q.id, 1, v_today + 1, 1, now())
      on conflict (question_id) do update
        set box = 1, due_on = v_today + 1, wrong_count = review_items.wrong_count + 1, learned = false, last_seen = now();
    elsif p_kind = 'review' and v_due then
      update review_items
         set right_count = right_count + 1,
             learned = box >= 5,
             box = least(box + 1, 5),
             due_on = v_today + private.review_interval(least(box + 1, 5)),
             last_seen = now()
       where question_id = q.id;
      v_xp := v_xp + 2;
    end if;

    v_results := v_results || jsonb_build_object(
      'question_id', q.id, 'chosen', v_chosen, 'answer', q.answer, 'correct', v_correct, 'explanation', q.explanation
    );
  end loop;

  v_passed := v_score * 100 >= v_need * v_total;
  if p_kind in ('lesson', 'exam') and v_passed then
    v_first := not exists (
      select 1 from attempts
      where kind = p_kind and passed and id <> v_attempt
        and (case when p_kind = 'lesson' then lesson_id = v_lesson.id else stage_id = v_stage.id end)
    );
    if v_first then
      v_xp := case when p_kind = 'lesson' then v_lesson.xp else 100 end + 5 * v_score;
    end if;
  end if;

  update attempts
     set score = v_score, total = v_total, passed = v_passed, first_pass = v_first, xp = v_xp,
         -- only first passes of lessons and exams go to My Level
         mylevel_result = case when v_first then '' else 'skip' end,
         mylevel_synced_at = case when v_first then null else now() end
   where id = v_attempt;

  return jsonb_build_object(
    'attempt_id', v_attempt, 'kind', p_kind, 'score', v_score, 'total', v_total, 'passed', v_passed,
    'need_percent', v_need, 'first_pass', v_first, 'xp', v_xp, 'results', v_results
  );
end $$;

-- ---------------------------------------------------------------- writing content

create or replace function private.category_id(p_ref text) returns uuid
language sql stable as $$
  select id from public.categories where id::text = p_ref or slug = lower(p_ref) limit 1
$$;

create or replace function public.save_category(p jsonb) returns uuid
language plpgsql security definer set search_path = private, extensions, public as $$
declare v_id uuid;
begin
  perform private.require_editor();
  v_id := private.category_id(coalesce(p ->> 'id', p ->> 'slug'));
  if v_id is null then
    insert into categories (slug, name, icon, color, description, sort_order)
    values (
      p ->> 'slug', p ->> 'name', coalesce(p ->> 'icon', '📘'), coalesce(p ->> 'color', '#2dd4bf'),
      coalesce(p ->> 'description', ''),
      coalesce((p ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from categories))
    ) returning id into v_id;
  else
    update categories set
      name = coalesce(p ->> 'name', name),
      icon = coalesce(p ->> 'icon', icon),
      color = coalesce(p ->> 'color', color),
      description = coalesce(p ->> 'description', description),
      sort_order = coalesce((p ->> 'sort_order')::int, sort_order),
      archived = coalesce((p ->> 'archived')::boolean, archived)
    where id = v_id;
  end if;
  return v_id;
end $$;

create or replace function public.save_stage(p jsonb) returns uuid
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_cat uuid;
begin
  perform private.require_editor();
  if v_id is null then
    v_cat := private.category_id(p ->> 'category');
    if v_cat is null then raise exception 'ไม่พบหมวด "%"', p ->> 'category'; end if;
    insert into stages (category_id, title, description, sort_order, pass_percent, exam_size)
    values (
      v_cat, p ->> 'title', coalesce(p ->> 'description', ''),
      coalesce((p ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from stages where category_id = v_cat)),
      coalesce((p ->> 'pass_percent')::int, 80), coalesce((p ->> 'exam_size')::int, 10)
    ) returning id into v_id;
  else
    update stages set
      title = coalesce(p ->> 'title', title),
      description = coalesce(p ->> 'description', description),
      sort_order = coalesce((p ->> 'sort_order')::int, sort_order),
      pass_percent = coalesce((p ->> 'pass_percent')::int, pass_percent),
      exam_size = coalesce((p ->> 'exam_size')::int, exam_size),
      archived = coalesce((p ->> 'archived')::boolean, archived)
    where id = v_id;
    if not found then raise exception 'ไม่พบขั้น %', v_id; end if;
  end if;
  return v_id;
end $$;

-- Questions: [{"id"?: uuid, "prompt", "choices": [...], "answer": 0, "explanation"}]
create or replace function private.save_questions(p_stage uuid, p_lesson uuid, p_questions jsonb, p_replace boolean) returns int
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  q jsonb;
  v_keep uuid[] := '{}';
  v_id uuid;
  v_n int := 0;
begin
  if p_questions is null then return 0; end if;
  if jsonb_typeof(p_questions) <> 'array' then raise exception 'questions ต้องเป็น array'; end if;
  for q in select * from jsonb_array_elements(p_questions) loop
    v_n := v_n + 1;
    v_id := nullif(q ->> 'id', '')::uuid;
    if v_id is not null then
      update questions set
        prompt = q ->> 'prompt', choices = q -> 'choices', answer = (q ->> 'answer')::int,
        explanation = coalesce(q ->> 'explanation', ''), sort_order = v_n, archived = false
      where id = v_id and stage_id = p_stage and lesson_id is not distinct from p_lesson;
      if not found then raise exception 'ไม่พบคำถาม % ในบทนี้', v_id; end if;
    else
      insert into questions (stage_id, lesson_id, prompt, choices, answer, explanation, sort_order)
      values (p_stage, p_lesson, q ->> 'prompt', q -> 'choices', (q ->> 'answer')::int, coalesce(q ->> 'explanation', ''), v_n)
      returning id into v_id;
    end if;
    v_keep := v_keep || v_id;
  end loop;
  if p_replace then
    -- questions are never deleted, so past answers keep their meaning
    update questions set archived = true
    where stage_id = p_stage and lesson_id is not distinct from p_lesson and not (id = any (v_keep)) and not archived;
  end if;
  return v_n;
end $$;

create or replace function public.save_lesson(p jsonb) returns uuid
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_stage uuid := nullif(p ->> 'stage_id', '')::uuid;
begin
  perform private.require_editor();
  if v_id is null then
    if v_stage is null or not exists (select 1 from stages where id = v_stage) then
      raise exception 'ไม่พบขั้น %', p ->> 'stage_id';
    end if;
    insert into lessons (stage_id, title, summary, body, minutes, xp, sort_order)
    values (
      v_stage, p ->> 'title', coalesce(p ->> 'summary', ''), coalesce(p ->> 'body', ''),
      coalesce((p ->> 'minutes')::int, 7), coalesce((p ->> 'xp')::int, 20),
      coalesce((p ->> 'sort_order')::int, (select coalesce(max(sort_order), 0) + 10 from lessons where stage_id = v_stage))
    ) returning id into v_id;
  else
    update lessons set
      title = coalesce(p ->> 'title', title),
      summary = coalesce(p ->> 'summary', summary),
      body = coalesce(p ->> 'body', body),
      minutes = coalesce((p ->> 'minutes')::int, minutes),
      xp = coalesce((p ->> 'xp')::int, xp),
      sort_order = coalesce((p ->> 'sort_order')::int, sort_order),
      archived = coalesce((p ->> 'archived')::boolean, archived)
    where id = v_id
    returning stage_id into v_stage;
    if v_stage is null then raise exception 'ไม่พบบทเรียน %', v_id; end if;
  end if;
  if p ? 'questions' then
    perform private.save_questions(v_stage, v_id, p -> 'questions', true);
  end if;
  return v_id;
end $$;

-- Extra questions used only in a stage exam (added, never replaced).
create or replace function public.add_exam_questions(p_stage uuid, p_questions jsonb) returns int
language plpgsql security definer set search_path = private, extensions, public as $$
begin
  perform private.require_editor();
  if not exists (select 1 from stages where id = p_stage) then raise exception 'ไม่พบขั้น %', p_stage; end if;
  return private.save_questions(p_stage, null, p_questions, false);
end $$;

create or replace function public.resolve_topic_request(p_id uuid, p_note text) returns void
language plpgsql security definer set search_path = private, extensions, public as $$
begin
  perform private.require_editor();
  update topic_requests set status = 'done', note = coalesce(p_note, ''), resolved_at = now() where id = p_id;
  if not found then raise exception 'ไม่พบคำขอ %', p_id; end if;
end $$;

-- ---------------------------------------------------------------- My Level outbox

-- Claims unsent first passes (so two tabs never send the same one twice).
create or replace function public.claim_mylevel_sync(p_limit int default 20) returns table (
  id uuid, kind text, created_at timestamptz, score int, total int, xp int, minutes int,
  title text, stage_title text, category_name text
)
language plpgsql security definer set search_path = private, extensions, public as $$
begin
  perform private.require_editor();
  return query
  with picked as (
    select a.id from attempts a
    where a.first_pass and (a.mylevel_synced_at is null
      or (a.mylevel_result = 'sending' and a.mylevel_synced_at < now() - interval '10 minutes'))
    order by a.created_at
    limit greatest(1, least(coalesce(p_limit, 20), 50))
    for update skip locked
  ), claimed as (
    update attempts a set mylevel_synced_at = now(), mylevel_result = 'sending'
    from picked where a.id = picked.id
    returning a.*
  )
  select c.id, c.kind, c.created_at, c.score, c.total, c.xp,
         case when c.kind = 'lesson' then l.minutes else 15 end,
         case when c.kind = 'lesson' then l.title else 'สอบท้ายขั้น: ' || s.title end,
         s.title, cat.name
  from claimed c
  join stages s on s.id = c.stage_id
  join categories cat on cat.id = c.category_id
  left join lessons l on l.id = c.lesson_id
  order by c.created_at;
end $$;

-- p_ok false puts it back in the queue to retry later.
create or replace function public.finish_mylevel_sync(p_id uuid, p_ok boolean, p_result text) returns void
language plpgsql security definer set search_path = private, extensions, public as $$
begin
  perform private.require_editor();
  update attempts
     set mylevel_synced_at = case when p_ok then now() else null end,
         mylevel_result = left(coalesce(p_result, case when p_ok then 'ok' else 'error' end), 300)
   where id = p_id and first_pass;
end $$;

revoke all on function private.review_interval(int), private.category_id(text),
  private.save_questions(uuid, uuid, jsonb, boolean) from public, anon, authenticated;
grant execute on function public.submit_attempt(text, uuid, jsonb), public.save_category(jsonb), public.save_stage(jsonb),
  public.save_lesson(jsonb), public.add_exam_questions(uuid, jsonb), public.resolve_topic_request(uuid, text),
  public.claim_mylevel_sync(int), public.finish_mylevel_sync(uuid, boolean, text) to anon, authenticated;
