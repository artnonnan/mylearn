-- MyLearn: the owner's own course site. Lessons, multiple-choice quizzes, stage exams,
-- spaced review of wrong answers, XP per category and an overall Level.
-- The whole site is owner-only: every table can be read only with a PIN session.

create extension if not exists pgcrypto;
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- ---------------------------------------------------------------- content

create table categories (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique check (slug ~ '^[a-z0-9-]+$'),
  name        text not null,
  icon        text not null default '📘',
  color       text not null default '#2dd4bf',
  description text not null default '',
  sort_order  int not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

create table stages (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid not null references categories (id) on delete restrict,
  title        text not null,
  description  text not null default '',
  sort_order   int not null default 0,
  pass_percent int not null default 80 check (pass_percent between 1 and 100),
  exam_size    int not null default 10 check (exam_size between 1 and 50),
  archived     boolean not null default false,
  created_at   timestamptz not null default now()
);
create index stages_category_idx on stages (category_id, sort_order);

create table lessons (
  id         uuid primary key default gen_random_uuid(),
  stage_id   uuid not null references stages (id) on delete restrict,
  title      text not null,
  summary    text not null default '',
  body       text not null default '',
  minutes    int not null default 7 check (minutes between 1 and 60),
  xp         int not null default 20 check (xp between 0 and 500),
  sort_order int not null default 0,
  archived   boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index lessons_stage_idx on lessons (stage_id, sort_order);

-- lesson_id null = a question used only in the stage exam
create table questions (
  id          uuid primary key default gen_random_uuid(),
  stage_id    uuid not null references stages (id) on delete restrict,
  lesson_id   uuid references lessons (id) on delete restrict,
  prompt      text not null,
  choices     jsonb not null check (jsonb_typeof(choices) = 'array' and jsonb_array_length(choices) between 2 and 6),
  answer      int not null,
  explanation text not null default '',
  sort_order  int not null default 0,
  archived    boolean not null default false,
  created_at  timestamptz not null default now(),
  check (answer >= 0 and answer < jsonb_array_length(choices))
);
create index questions_lesson_idx on questions (lesson_id);
create index questions_stage_idx on questions (stage_id);

create table topic_requests (
  id          uuid primary key default gen_random_uuid(),
  text        text not null check (length(trim(text)) > 0),
  status      text not null default 'open' check (status in ('open', 'done')),
  note        text not null default '',
  created_at  timestamptz not null default now(),
  resolved_at timestamptz
);

-- ---------------------------------------------------------------- learning record

create table attempts (
  id                uuid primary key default gen_random_uuid(),
  kind              text not null check (kind in ('lesson', 'exam', 'review')),
  category_id       uuid references categories (id) on delete restrict,
  stage_id          uuid references stages (id) on delete restrict,
  lesson_id         uuid references lessons (id) on delete restrict,
  score             int not null,
  total             int not null,
  passed            boolean not null,
  first_pass        boolean not null default false,
  xp                int not null default 0,
  created_at        timestamptz not null default now(),
  mylevel_synced_at timestamptz,
  mylevel_result    text not null default ''
);
create index attempts_created_idx on attempts (created_at);
create index attempts_lesson_idx on attempts (lesson_id);
create index attempts_stage_idx on attempts (stage_id);

create table answers (
  id          bigserial primary key,
  attempt_id  uuid not null references attempts (id) on delete cascade,
  question_id uuid not null references questions (id) on delete restrict,
  chosen      int not null,
  correct     boolean not null
);
create index answers_attempt_idx on answers (attempt_id);
create index answers_question_idx on answers (question_id);

-- Leitner boxes: a wrong answer goes to box 1 (due tomorrow); each right answer in review
-- moves it up a box (2, 4, 7, 15 days); right again in box 5 means learned.
create table review_items (
  question_id uuid primary key references questions (id) on delete restrict,
  box         int not null default 1 check (box between 1 and 5),
  due_on      date not null,
  wrong_count int not null default 0,
  right_count int not null default 0,
  learned     boolean not null default false,
  last_seen   timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

create table change_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  actor      text not null default '',
  table_name text not null,
  row_id     text not null default '',
  op         text not null,
  before     jsonb,
  after      jsonb
);
create index change_log_row_idx on change_log (table_name, row_id);

-- ---------------------------------------------------------------- owner PIN sessions

create table private.edit_pin (
  id          int primary key default 1 check (id = 1),
  pin_hash    text,
  pin_version int not null default 1
);
insert into private.edit_pin (id) values (1);

create table private.edit_sessions (
  token_hash  text primary key,
  name        text not null,
  pin_version int not null,
  remember    boolean not null default true,
  expires_at  timestamptz,
  created_at  timestamptz not null default now(),
  last_seen   timestamptz not null default now()
);

create table private.pin_failures (
  id bigserial primary key,
  ip text not null,
  at timestamptz not null default now()
);
create index pin_failures_at_idx on private.pin_failures (at);

create or replace function private.header(p_name text) returns text
language sql stable as $$
  select nullif(current_setting('request.headers', true), '')::json ->> p_name
$$;

create or replace function private.client_ip() returns text
language sql stable as $$
  select coalesce(
    nullif(trim(private.header('cf-connecting-ip')), ''),
    nullif(trim(split_part(private.header('x-forwarded-for'), ',', 1)), ''),
    'unknown'
  )
$$;

create or replace function private.today() returns date
language sql stable as $$
  select (now() at time zone 'Asia/Bangkok')::date
$$;

create or replace function public.editor_name() returns text
language sql stable security definer set search_path = private, extensions, public as $$
  select s.name
  from private.edit_sessions s
  join private.edit_pin p on p.id = 1
  where s.token_hash = encode(digest(private.header('x-edit-token'), 'sha256'), 'hex')
    and s.pin_version = p.pin_version
    and (s.expires_at is null or s.expires_at > now())
$$;

create or replace function public.is_editor() returns boolean
language sql stable security definer set search_path = private, extensions, public as $$
  select public.editor_name() is not null
$$;

create or replace function public.pin_is_set() returns boolean
language sql stable security definer set search_path = private, extensions, public as $$
  select pin_hash is not null from private.edit_pin where id = 1
$$;

-- Run once in the Supabase SQL editor (as postgres): select private.set_pin('123456');
-- Changing the PIN signs out every device and the MCP server.
create or replace function private.set_pin(p_pin text) returns int
language plpgsql security definer set search_path = private, extensions, public as $$
declare v_ver int;
begin
  if p_pin is null or p_pin !~ '^\d{4,12}$' then
    raise exception 'PIN ต้องเป็นตัวเลข 4-12 หลัก';
  end if;
  update private.edit_pin
     set pin_hash = crypt(p_pin, gen_salt('bf')), pin_version = pin_version + 1
   where id = 1
  returning pin_version into v_ver;
  delete from private.edit_sessions where pin_version < v_ver;
  return v_ver;
end $$;

create or replace function private.pin_login(p_pin text, p_name text, p_remember boolean) returns jsonb
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  v_ip text := private.client_ip();
  v_name text := left(trim(coalesce(p_name, '')), 40);
  v_remember boolean := coalesce(p_remember, true);
  v_hash text;
  v_ver int;
  v_token text;
begin
  if v_name = '' then v_name := 'owner'; end if;
  delete from private.pin_failures where at < now() - interval '2 days';

  if (select count(*) from private.pin_failures where ip = v_ip and at > now() - interval '15 minutes') >= 5 then
    return jsonb_build_object('ok', false, 'error', 'กรอกผิดหลายครั้ง กรุณารอ 15 นาทีแล้วลองใหม่');
  end if;
  if (select count(*) from private.pin_failures where at > now() - interval '1 hour') >= 20 then
    return jsonb_build_object('ok', false, 'error', 'มีการกรอก PIN ผิดหลายครั้ง ระบบล็อกการเข้าสู่ระบบไว้ชั่วคราว ลองใหม่ในอีก 1 ชั่วโมง');
  end if;

  select pin_hash, pin_version into v_hash, v_ver from private.edit_pin where id = 1;
  if v_hash is null then
    return jsonb_build_object('ok', false, 'error', 'ยังไม่ได้ตั้ง PIN ให้ตั้งใน Supabase ก่อน (ดู README)');
  end if;
  if crypt(coalesce(p_pin, ''), v_hash) <> v_hash then
    insert into private.pin_failures (ip) values (v_ip);
    return jsonb_build_object('ok', false, 'error', 'PIN ไม่ถูกต้อง');
  end if;

  v_token := encode(gen_random_bytes(32), 'hex');
  insert into private.edit_sessions (token_hash, name, pin_version, remember, expires_at)
  values (
    encode(digest(v_token, 'sha256'), 'hex'), v_name, v_ver, v_remember,
    now() + case when v_remember then interval '180 days' else interval '12 hours' end
  );
  delete from private.pin_failures where ip = v_ip;
  return jsonb_build_object('ok', true, 'token', v_token, 'name', v_name, 'remember', v_remember);
end $$;

-- Used by the MCP server (Claude).
create or replace function public.login_edit(p_pin text, p_name text) returns jsonb
language sql security definer set search_path = private, extensions, public as $$
  select private.pin_login(p_pin, p_name, true)
$$;

-- Used by the site's login page.
create or replace function public.login_owner(p_pin text, p_remember boolean) returns jsonb
language sql security definer set search_path = private, extensions, public as $$
  select private.pin_login(p_pin, 'owner', p_remember)
$$;

create or replace function public.check_edit_session() returns text
language plpgsql security definer set search_path = private, extensions, public as $$
declare v_name text := public.editor_name();
begin
  if v_name is not null then
    update private.edit_sessions
       set last_seen = now(),
           expires_at = case when remember then now() + interval '180 days' else coalesce(expires_at, now() + interval '12 hours') end
     where token_hash = encode(digest(private.header('x-edit-token'), 'sha256'), 'hex');
  end if;
  return v_name;
end $$;

create or replace function public.logout_edit() returns void
language sql security definer set search_path = private, extensions, public as $$
  delete from private.edit_sessions where token_hash = encode(digest(private.header('x-edit-token'), 'sha256'), 'hex')
$$;

create or replace function private.require_editor() returns text
language plpgsql stable security definer set search_path = private, extensions, public as $$
declare v_name text := public.editor_name();
begin
  if v_name is null then
    raise exception 'ต้องเข้าสู่ระบบก่อน' using errcode = '42501';
  end if;
  return v_name;
end $$;

-- ---------------------------------------------------------------- history

create or replace function private.log_change() returns trigger
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  v_row jsonb := coalesce(to_jsonb(new), to_jsonb(old));
begin
  if tg_op = 'UPDATE' and to_jsonb(new) = to_jsonb(old) then
    return new;
  end if;
  insert into public.change_log (actor, table_name, row_id, op, before, after)
  values (
    coalesce(public.editor_name(), 'system'),
    tg_table_name,
    coalesce(v_row ->> 'id', ''),
    lower(tg_op),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('UPDATE', 'INSERT') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

create or replace function private.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;
create trigger lessons_touch before update on lessons for each row execute function private.touch_updated_at();

create or replace function private.append_only() returns trigger
language plpgsql as $$
begin
  raise exception 'ตาราง % แก้ไขหรือลบไม่ได้ ให้เพิ่มแถวใหม่แทน', tg_table_name;
end $$;
create trigger change_log_append_only before update or delete on change_log for each row execute function private.append_only();

do $$
declare t text;
begin
  foreach t in array array['categories', 'stages', 'lessons', 'questions', 'topic_requests'] loop
    execute format('create trigger %I after insert or update or delete on %I for each row execute function private.log_change()', t || '_log', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row level security

do $$
declare t text;
begin
  foreach t in array array['categories', 'stages', 'lessons', 'questions', 'topic_requests', 'attempts', 'answers', 'review_items', 'change_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy read_all on %I for select to anon, authenticated using (true)', t);
    execute format('create policy owner_only on %I as restrictive for select to anon, authenticated using ((select public.is_editor()))', t);
  end loop;

  -- attempts, answers and review_items are written only through submit_attempt()
  foreach t in array array['categories', 'stages', 'lessons', 'questions', 'topic_requests'] loop
    execute format('create policy editors_insert on %I for insert to anon, authenticated with check ((select public.is_editor()))', t);
    execute format('create policy editors_update on %I for update to anon, authenticated using ((select public.is_editor())) with check ((select public.is_editor()))', t);
  end loop;
end $$;

grant usage on schema public to anon, authenticated;
revoke all on all tables in schema public from anon, authenticated;
grant select on categories, stages, lessons, questions, topic_requests, attempts, answers, review_items, change_log to anon, authenticated;
grant insert, update on categories, stages, lessons, questions, topic_requests to anon, authenticated;

revoke all on function private.header(text), private.client_ip(), private.today(), private.set_pin(text),
  private.pin_login(text, text, boolean), private.require_editor(), private.log_change(),
  private.touch_updated_at(), private.append_only() from public, anon, authenticated;
grant execute on function public.editor_name(), public.is_editor(), public.pin_is_set(), public.login_edit(text, text),
  public.login_owner(text, boolean), public.check_edit_session(), public.logout_edit() to anon, authenticated;
