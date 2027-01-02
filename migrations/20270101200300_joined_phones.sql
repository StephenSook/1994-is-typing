-- A second phone in a guest shop. From "Guest shops and joined phones" in docs/plan/CONTRACT.md.
-- A wrong, used and ended invitation are one answer, letter for letter.

alter table private.settings add column pages text not null default '',       -- the address of our pages, without a slash at the end
  add column invite_time interval not null default '5 minutes',
  add column looks_a_minute integer not null default 30;                        -- at an invitation, from one address
alter table private.guest_opens add column what text not null default 'open' check (what in ('open', 'look'));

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
  if (select count(*) from private.guest_opens o where o.what = 'open' and o.address_hash = v_mark and o.at > now() - interval '1 minute') >= t.opens_a_minute
     or (select count(*) from private.guest_opens o where o.what = 'open' and o.address_hash = v_mark and o.at > now() - interval '1 hour') >= t.opens_an_hour
     or (select count(*) from private.guest_opens o where o.what = 'open' and o.at > now() - interval '1 hour') >= t.opens_for_everyone then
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

create function private.no_such_invitation() returns void
language plpgsql stable set search_path = '' as $$
begin
  perform private.refuse(410, 'gone', 'this invitation does not work any more');
end $$;

-- The first session of a guest shop: the phone that opened it.
create function private.enter_first(credential text) returns private.caller
language plpgsql volatile set search_path = '' as $$
declare
  who private.caller := private.enter(null, credential);
begin
  if not exists (select from private.guest_sessions g where g.id = who.session_id and g.first) then
    perform private.refuse(403, 'only_the_first', 'only the phone that opened this shop can do this');
  end if;
  return who;
end $$;

-- An invitation that still works, and its shop held. So the same invitation cannot let two phones in.
create function private.hold_invitation(token text) returns private.invitations
language plpgsql volatile set search_path = '' as $$
declare
  v_hash bytea := private.secret_hash(token);
  i private.invitations;
begin
  perform private.only_post();
  perform from private.shops s where s.id = (select t.shop_id from private.invitations t where t.token_hash = v_hash) for update;
  select t.* into i from private.invitations t join private.shops s on s.id = t.shop_id
   where t.token_hash = v_hash and t.used_at is null and t.ends_at > clock_timestamp() and s.kind = 'guest' and s.ends_at > clock_timestamp();
  if not found then
    perform private.no_such_invitation();
  end if;
  return i;
end $$;

-- The link is here once and nowhere else. Its secret part stands behind the #, which no browser sends to a server.
create function public.make_invitation(guest_credential text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter_first(guest_credential);
  v_token text := private.new_secret();
  i private.invitations;
begin
  perform from private.shops s where s.id = who.shop_id for update;
  if (select count(*) from private.invitations t where t.shop_id = who.shop_id and t.used_at is null and t.ends_at > clock_timestamp()) >= 10
     or (select count(*) from private.guest_sessions g where g.shop_id = who.shop_id and g.ended_at is null) >= 20 then
    perform private.refuse(429, 'too_many_phones', 'too many phones, take one out first');
  end if;
  insert into private.invitations (shop_id, token_hash, ends_at)
  select who.shop_id, private.secret_hash(v_token), date_trunc('milliseconds', least(clock_timestamp() + t.invite_time, s.ends_at)) from private.settings t, private.shops s where s.id = who.shop_id
  returning * into strict i;
  return jsonb_build_object('invitationId', i.id, 'link', (select t.pages from private.settings t) || '/join#' || v_token, 'endsAt', private.utc(i.ends_at));
end $$;

-- The phones that came in with an invitation and are still here.
create function public.list_joined(guest_credential text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter_first(guest_credential);
begin
  return (select coalesce(jsonb_agg(jsonb_build_object('invitationId', g.made_from_invite, 'joinedAt', private.utc(g.made_at)) order by g.made_at, g.id), '[]')
            from private.guest_sessions g where g.shop_id = who.shop_id and g.made_from_invite is not null and g.ended_at is null);
end $$;

-- What the phone shows before it asks its person. It uses nothing up.
create function public.inspect_invitation(invitation text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_mark bytea := private.address_mark((select t.salt from private.settings t));
  i private.invitations := private.hold_invitation(invitation);
begin
  if (select count(*) from private.guest_opens o where o.what = 'look' and o.address_hash = v_mark and o.at > now() - interval '1 minute') >= (select t.looks_a_minute from private.settings t) then
    perform private.refuse(429, 'too_many_looks', 'too many tries, wait a minute');
  end if;
  insert into private.guest_opens (address_hash, what) values (v_mark, 'look');
  return (select jsonb_build_object('name', s.name, 'kind', s.kind, 'endsAt', private.utc(i.ends_at)) from private.shops s where s.id = i.shop_id);
end $$;

create function public.join_guest_shop(invitation text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  i private.invitations := private.hold_invitation(invitation);
  v_credential text := private.new_secret();
  s private.shops;
begin
  select * into strict s from private.shops t where t.id = i.shop_id;
  update private.invitations t set used_at = clock_timestamp() where t.id = i.id;
  insert into private.guest_sessions (shop_id, credential_hash, made_from_invite, first, ends_at) values (s.id, private.secret_hash(v_credential), i.id, false, s.ends_at);
  return jsonb_build_object('shopId', s.id, 'guestCredential', v_credential, 'endsAt', private.utc(s.ends_at));
end $$;

drop function public.end_guest_session(text);
-- Without an invitation: the session that calls. With one: the phone that came in with it, or the invitation itself while nobody has used it. The shop goes on.
create function public.end_guest_session(guest_credential text, invitation_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller;
begin
  if end_guest_session.invitation_id is null then
    who := private.enter(null, guest_credential);
    update private.guest_sessions g set ended_at = clock_timestamp() where g.id = who.session_id;
    return '{"ended": true}';
  end if;
  who := private.enter_first(guest_credential);
  perform from private.shops s where s.id = who.shop_id for update;
  update private.invitations i set ends_at = least(i.ends_at, clock_timestamp()) where i.id = end_guest_session.invitation_id and i.shop_id = who.shop_id;
  if not found then
    perform private.no_such_invitation();
  end if;
  update private.guest_sessions g set ended_at = clock_timestamp() where g.made_from_invite = end_guest_session.invitation_id and g.ended_at is null;
  return '{"ended": true}';
end $$;

-- The whole shop, with every phone and every invitation in it.
create function public.end_guest_shop(guest_credential text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter_first(guest_credential);
  s private.shops;
begin
  perform from private.shops t where t.id = who.shop_id for update;
  update private.shops t set ends_at = least(t.ends_at, clock_timestamp()) where t.id = who.shop_id returning * into strict s;
  update private.guest_sessions g set ended_at = clock_timestamp() where g.shop_id = s.id and g.ended_at is null;
  update private.invitations i set ends_at = least(i.ends_at, clock_timestamp()) where i.shop_id = s.id;
  perform private.is_over(s);
  return '{"ended": true}';
end $$;

grant execute on function public.make_invitation(text),
  public.list_joined(text),
  public.inspect_invitation(text),
  public.join_guest_shop(text),
  public.end_guest_session(text, uuid),
  public.end_guest_shop(text) to anon, authenticated;
