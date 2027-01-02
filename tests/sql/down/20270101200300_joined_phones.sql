-- The functions from before come back as they were.
set local check_function_bodies = off;
drop function public.end_guest_shop(text);
drop function public.end_guest_session(text, uuid);
drop function public.join_guest_shop(text);
drop function public.inspect_invitation(text);
drop function public.list_joined(text);
drop function public.make_invitation(text);
drop function private.hold_invitation(text);
drop function private.enter_first(text);
drop function private.no_such_invitation();
alter table private.guest_opens drop column what;
alter table private.settings drop column looks_a_minute, drop column invite_time, drop column pages;
create or replace function public.open_guest_shop() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  t private.settings;
  s private.shops;
  v_credential text := private.new_secret();
  v_mark bytea;
  v_ends timestamptz;
begin
  perform private.only_post();
  select * into strict t from private.settings;
  v_mark := private.address_mark(t.salt);
  perform pg_advisory_xact_lock(1994, 1);                  -- one at a time, or two calls take the last place together
  if (select count(*) from private.guest_opens o where o.address_hash = v_mark and o.at > now() - interval '1 minute') >= t.opens_a_minute
     or (select count(*) from private.guest_opens o where o.address_hash = v_mark and o.at > now() - interval '1 hour') >= t.opens_an_hour
     or (select count(*) from private.guest_opens o where o.at > now() - interval '1 hour') >= t.opens_for_everyone then
    perform private.refuse(429, 'too_many_shops', 'too many new shops, try again later');
  end if;
  insert into private.guest_opens (address_hash) values (v_mark);
  delete from private.guest_opens o where o.at < now() - interval '1 day';

  v_ends := date_trunc('milliseconds', now() + t.guest_time);
  insert into private.shops (kind, program_id, country, time_zone, language, ends_at)
  select 'guest', p.id, 'US', t.guest_time_zone, 'en', v_ends from private.programs p where p.id = t.guest_program
  returning * into s;
  if not found then
    perform private.refuse(503, 'no_program', 'no program is ready');
  end if;
  perform private.start_book(s);
  insert into private.guest_sessions (shop_id, credential_hash, first, ends_at) values (s.id, private.secret_hash(v_credential), true, v_ends);
  return jsonb_build_object('shopId', s.id, 'guestCredential', v_credential, 'endsAt', private.utc(v_ends));
end $$;
create function public.end_guest_session(guest_credential text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.only_post();
  update private.guest_sessions g set ended_at = now()
   where g.credential_hash = private.secret_hash(end_guest_session.guest_credential) and g.ended_at is null and g.ends_at > now();
  if not found then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  return jsonb_build_object('ended', true);
end $$;
grant execute on function public.end_guest_session(text) to anon, authenticated;
