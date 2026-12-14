-- The site sets the very first PIN itself, so nobody has to open the Supabase SQL editor.
--
-- How it works: the owner types their PIN on the login page. The server route /api/first-pin
-- compares it with EDIT_PIN (a Vercel secret) and only on a match calls claim_first_pin.
-- claim_first_pin works only while no PIN is stored AND before private.edit_pin.first_pin_until,
-- a short window opened by hand (update private.edit_pin set first_pin_until = now() + interval '12 hours').
-- It can never change a PIN that already exists, and the window closes as soon as a PIN is set.
alter table private.edit_pin add column if not exists first_pin_until timestamptz;

create or replace function public.claim_first_pin(p_pin text) returns jsonb
language plpgsql security definer set search_path = private, extensions, public as $$
declare
  v_hash text;
  v_until timestamptz;
begin
  select pin_hash, first_pin_until into v_hash, v_until from private.edit_pin where id = 1 for update;
  if v_hash is not null then
    return jsonb_build_object('ok', false, 'error', 'ตั้ง PIN ไว้แล้ว');
  end if;
  if v_until is null or v_until < now() then
    return jsonb_build_object('ok', false, 'error', 'ยังไม่เปิดให้ตั้ง PIN ครั้งแรก');
  end if;
  perform private.set_pin(p_pin);
  update private.edit_pin set first_pin_until = null where id = 1;
  return jsonb_build_object('ok', true);
end $$;

revoke all on function public.claim_first_pin(text) from public;
grant execute on function public.claim_first_pin(text) to anon, authenticated;
