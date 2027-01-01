-- The functions from before come back as they were.
set local check_function_bodies = off;
drop function private.device_of(private.caller);
drop function private.that_fits(jsonb);
drop function private.most_bytes();
drop function public.shop_picture(uuid, integer, text, integer, uuid);
drop function private.of_session(uuid, uuid);
drop function private.no_such_shop();
alter type private.caller drop attribute rights;
comment on column private.jobs.made_by_session is null;
drop table private.member_sessions;
drop trigger guest_sessions_rights on private.guest_sessions;
drop trigger members_rights on private.members;
drop function private.next_rights();
alter table private.guest_sessions drop column device_id, drop column rights_version;
alter table private.members drop column rights_version;
alter table private.shops drop column last_rights;
create or replace function private.my_shops(shop uuid, credential text) returns setof private.caller
language sql stable set search_path = '' as $$
  select m.shop_id, m.role, m.user_id, null::uuid
    from private.members m join private.shops s on s.id = m.shop_id
   where m.user_id = (select auth.uid()) and s.kind = 'shop' and case when shop is null then credential is null else m.shop_id = shop end
  union all
  -- Found by the hash of 244 random bits. The time spent in the index says nothing about the credential.
  select g.shop_id, 'guest', null, g.id
    from private.guest_sessions g join private.shops s on s.id = g.shop_id
   where g.credential_hash = private.secret_hash(credential) and (shop is null or g.shop_id = shop)
     and g.ended_at is null and g.ends_at > clock_timestamp() and s.kind = 'guest' and s.ends_at > clock_timestamp()
$$;
create or replace function private.enter(shop uuid, credential text) returns private.caller
language plpgsql stable set search_path = '' as $$
declare
  found_shops private.caller[];
begin
  perform private.only_post();
  if credential is null and (select auth.uid()) is null then
    perform private.refuse(401, 'no_sign_in', 'sign in or open a guest shop');
  end if;
  select array_agg(m) into found_shops from private.my_shops(shop, credential) m;
  if found_shops is null then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  if cardinality(found_shops) > 1 then
    perform private.refuse(422, 'which_shop', 'say which shop');
  end if;
  return found_shops[1];
end $$;
create or replace function private.session_of(who private.caller) returns text
language sql immutable set search_path = '' as $$ select coalesce(who.session_id::text, who.user_id) $$;
create or replace function public.may_open(shop_id uuid, guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(coalesce(may_open.shop_id, '00000000-0000-0000-0000-000000000000'), guest_credential);
  s private.shops;
begin
  select * into strict s from private.shops t where t.id = who.shop_id;
  -- `session` goes into the token of the door, so that the machine knows whose keys it hears.
  return jsonb_strip_nulls(jsonb_build_object('shopId', s.id, 'role', who.role, 'session', private.session_of(who), 'kind', s.kind, 'place', s.write_place, 'programId', s.program_id,
    'region', s.region, 'sees', case when private.sees_all(s.program_id, who.role) then 'everything' else 'no_screen' end, 'endsAt', private.utc(s.ends_at), 'work', private.has_work(s.id)));
end $$;
create function public.shop_picture(shop_id uuid, fence integer, secret text, runner integer, for_role text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(shop_picture.shop_id, shop_picture.fence, shop_picture.secret, shop_picture.runner);
begin
  if for_role is null or for_role not in ('owner', 'staff', 'guest') then
    perform private.refuse(422, 'no_role', 'for which role');
  end if;
  return jsonb_build_object('headRev', s.head_rev, 'eventNo', s.last_event, 'paused', s.paused_reason is not null,
    'jobs', (select coalesce(jsonb_agg(private.job_view(x.j, for_role) order by (x.j).seq), '[]') from (
      (select j from private.jobs j where j.shop_id = s.id and j.state in ('waiting', 'typing', 'checking'))
      union all
      (select j from private.jobs j where j.shop_id = s.id and j.state not in ('waiting', 'typing', 'checking') order by j.seq desc limit 50)) x));
end $$;
create or replace function public.reserve_machine(shop_id uuid, secret_hash text, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops;
  m private.machines;
begin
  perform private.only_caller('gatekeeper', caller_key);
  if reserve_machine.secret_hash is null or reserve_machine.secret_hash !~ '^[0-9a-f]{64}$' then
    perform private.refuse(422, 'bad_hash', 'the hash of a secret is needed');
  end if;
  select * into s from private.shops t where t.id = reserve_machine.shop_id for update;
  if not found then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  if private.is_over(s) then
    return jsonb_build_object('over', true);               -- an error would take back what `is_over` has just ended
  end if;
  if s.write_place <> 'cloud' then
    perform private.refuse(409, 'place_moved', 'this shop types on its own computer');
  end if;
  select * into m from private.machines t where t.shop_id = s.id and t.fence = s.fence;
  if m.state in ('reserved', 'starting') and m.reserved_at <= clock_timestamp() - (select t.start_time from private.settings t) then
    update private.machines t set state = 'failed', stopped_at = clock_timestamp() where t.reservation_id = m.reservation_id;
    m := null;
  end if;
  if m.state in ('reserved', 'starting', 'ready', 'stopping') then
    return private.machine_view(m) || jsonb_build_object('mustStart', false, 'look', private.has_work(s.id));
  end if;
  update private.shops t set fence = t.fence + 1 where t.id = s.id returning * into s;
  insert into private.machines (shop_id, fence, secret_hash, reserved_at)
  values (s.id, s.fence, decode(reserve_machine.secret_hash, 'hex'), clock_timestamp()) returning * into m;
  return private.machine_view(m) || jsonb_build_object('mustStart', true, 'look', private.has_work(s.id));
end $$;
create or replace function private.hold_reservation(reservation uuid) returns private.machines
language plpgsql volatile set search_path = '' as $$
declare
  m private.machines;
begin
  perform from private.shops s where s.id = (select t.shop_id from private.machines t where t.reservation_id = reservation) for update;
  select * into m from private.machines t where t.reservation_id = reservation;
  if not found then
    perform private.refuse(404, 'not_found', 'not found');
  end if;
  return m;
end $$;
create or replace function private.new_request(s private.shops, who private.caller, id uuid, kind text, more jsonb) returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_build_object('id', new_request.id, 'shopId', s.id, 'placeVersion', s.place_version, 'place', 'cloud', 'kind', new_request.kind,
    'deviceId', coalesce(who.session_id, (select j.device_id from private.jobs j where j.shop_id = s.id and j.made_by = who.user_id order by j.seq desc limit 1), gen_random_uuid())) || more
$$;
create or replace function public.take_keyboard(request_id uuid, guest_credential text default null, shop_id uuid default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(take_keyboard.shop_id, guest_credential);
  s private.shops;
  j private.jobs;
  v_hash bytea := private.call_hash('take_keyboard', to_jsonb(private.session_of(who)));
begin
  perform private.need_number(request_id);
  select * into strict s from private.shops t where t.id = who.shop_id for update;
  if not private.sees_all(s.program_id, who.role) then
    perform private.refuse(403, 'only_the_owner', 'the old screen shows more than you may see');
  end if;
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is null then
    j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'desk', jsonb_build_object('sessionId', private.session_of(who))), v_hash);
  end if;
  return private.job_view(j, who.role);
end $$;
grant execute on function public.shop_picture(uuid, integer, text, integer, text) to anon;
