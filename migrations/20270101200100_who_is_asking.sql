-- Who is asking: one number for the rights of a person, one session for each sign-in, and one answer for a shop that is not theirs.
-- From the points 23, 65, 67 and 73 of docs/plan/DATABASE.md.

alter table private.shops add column last_rights integer not null default 0;
alter table private.members add column rights_version integer not null;
alter table private.guest_sessions add column rights_version integer not null, add column device_id uuid;

-- The next number of the shop, each time that somebody comes in or gets another role. So a person who left and came back never has an old one.
create function private.next_rights() returns trigger
language plpgsql volatile set search_path = '' as $$
begin
  update private.shops s set last_rights = s.last_rights + 1 where s.id = new.shop_id returning s.last_rights into new.rights_version;
  return new;
end $$;
create trigger members_rights before insert or update of role on private.members for each row execute function private.next_rights();
create trigger guest_sessions_rights before insert on private.guest_sessions for each row execute function private.next_rights();

-- Like `guest_sessions`, for people who signed in: one row for each sign-in and shop, so that two phones of one owner are two at the keyboard.
create table private.member_sessions (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null,
  user_id text not null,
  sign_in text not null,                                  -- `sid` of the token. Empty when the database does not get it
  device_id uuid,                                         -- the one that its last entry named
  made_at timestamptz not null default now(),
  unique (shop_id, user_id, sign_in),
  foreign key (shop_id, user_id) references private.members on delete cascade
);
alter table private.member_sessions enable row level security;
comment on column private.jobs.made_by_session is 'the session, of a guest or of a sign-in. Without made_by it was a guest';

alter type private.caller add attribute rights integer;

-- "Not there", "not yours" and "over" are one answer, letter for letter, so nobody can find out which shops there are.
create function private.no_such_shop() returns void
language plpgsql stable set search_path = '' as $$
begin
  perform private.refuse(410, 'gone', 'this shop is not open to you');
end $$;

-- The shops this caller may open, with the role in each. The one place that decides this.
-- Without a shop: a guest key says which one it is, also when the caller has signed in. A key that is over opens nothing then,
-- so what was meant for a guest shop can never reach a real one.
create or replace function private.my_shops(shop uuid, credential text) returns setof private.caller
language sql stable set search_path = '' as $$
  select m.shop_id, m.role, m.user_id, null::uuid, m.rights_version
    from private.members m join private.shops s on s.id = m.shop_id
   where m.user_id = (select auth.uid()) and s.kind = 'shop' and case when shop is null then credential is null else m.shop_id = shop end
  union all
  -- Found by the hash of 244 random bits. The time spent in the index says nothing about the credential.
  select g.shop_id, 'guest', null, g.id, g.rights_version
    from private.guest_sessions g join private.shops s on s.id = g.shop_id
   where g.credential_hash = private.secret_hash(credential) and (shop is null or g.shop_id = shop)
     and g.ended_at is null and g.ends_at > clock_timestamp() and s.kind = 'guest' and s.ends_at > clock_timestamp()
$$;

-- Without a shop it is the only one the caller has. "Not there", "not yours" and "over" end in the same line.
create or replace function private.enter(shop uuid, credential text) returns private.caller
language plpgsql volatile set search_path = '' as $$
declare
  found_shops private.caller[];
  who private.caller;
  v_sign_in text := coalesce(auth.jwt() ->> 'sid', '');
begin
  perform private.only_post();
  if credential is null and (select auth.uid()) is null then
    perform private.refuse(401, 'no_sign_in', 'sign in or open a guest shop');
  end if;
  select array_agg(m) into found_shops from private.my_shops(shop, credential) m;
  if found_shops is null then
    perform private.no_such_shop();
  end if;
  if cardinality(found_shops) > 1 then
    perform private.refuse(409, 'which_shop', 'say which shop');
  end if;
  who := found_shops[1];
  if who.session_id is null then
    insert into private.member_sessions (shop_id, user_id, sign_in) values (who.shop_id, who.user_id, v_sign_in) on conflict do nothing;
    select ms.id into strict who.session_id from private.member_sessions ms where ms.shop_id = who.shop_id and ms.user_id = who.user_id and ms.sign_in = v_sign_in;
  end if;
  return who;
end $$;

-- The same person, when the machine asks for one of its lines. Null when that session is over or may not come in any more.
create function private.of_session(shop uuid, session uuid) returns private.caller
language sql stable set search_path = '' as $$
  select (g.shop_id, 'guest', null, g.id, g.rights_version)::private.caller
    from private.guest_sessions g join private.shops s on s.id = g.shop_id
   where g.shop_id = shop and g.id = session and g.ended_at is null and g.ends_at > clock_timestamp() and s.ends_at > clock_timestamp()
  union all
  select (m.shop_id, m.role, m.user_id, ms.id, m.rights_version)::private.caller
    from private.member_sessions ms join private.members m using (shop_id, user_id) where ms.shop_id = shop and ms.id = session
$$;

create or replace function private.session_of(who private.caller) returns text
language sql immutable set search_path = '' as $$ select who.session_id::text $$;

-- The Gatekeeper asks this with the visitor's own sign-in or key, so it cannot open more than the visitor can.
create or replace function public.may_open(shop_id uuid, guest_credential text default null) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  who private.caller := private.enter(coalesce(may_open.shop_id, '00000000-0000-0000-0000-000000000000'), guest_credential);
  s private.shops;
begin
  select * into strict s from private.shops t where t.id = who.shop_id;
  -- `session` goes into the token of the door, so that the machine knows whose keys it hears.
  return jsonb_strip_nulls(jsonb_build_object('shopId', s.id, 'role', who.role, 'session', private.session_of(who), 'rightsVersion', who.rights, 'kind', s.kind, 'place', s.write_place, 'programId', s.program_id,
    'region', s.region, 'sees', case when private.sees_all(s.program_id, who.role) then 'everything' else 'no_screen' end, 'endsAt', private.utc(s.ends_at), 'work', private.has_work(s.id)));
end $$;

drop function public.shop_picture(uuid, integer, text, integer, text);
-- What a page gets first, for one session. Every job that is open, and the last ones that ended.
-- The machine compares `rightsVersion` with the ticket of that line. Another number closes the line before anything is sent.
create function public.shop_picture(shop_id uuid, fence integer, secret text, runner integer, for_session uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  s private.shops := private.as_machine(shop_picture.shop_id, shop_picture.fence, shop_picture.secret, shop_picture.runner);
  who private.caller := private.of_session(s.id, for_session);
  v_open jsonb;
  v_ended jsonb;
begin
  if who.session_id is null then
    perform private.refuse(410, 'session_over', 'this visit is over');
  end if;
  -- An open job holds no value of a box, so there is always room for all of them.
  select coalesce(jsonb_agg(private.job_view(j, who.role) order by j.seq), '[]') into v_open
    from private.jobs j where j.shop_id = s.id and j.state in ('waiting', 'typing', 'checking');
  -- Of those that ended the newest ones, as many as fit.
  select coalesce(jsonb_agg(z.view order by z.seq), '[]') into v_ended from (
    select y.seq, y.view, sum(octet_length(y.view::text) + 2) over (order by y.seq desc) as bytes from (
      select x.seq, private.that_fits(private.job_view(x.j, who.role)) as view from (
        select j.seq, j from private.jobs j where j.shop_id = s.id and j.state not in ('waiting', 'typing', 'checking') order by j.seq desc limit 50) x) y) z
   where z.bytes <= private.most_bytes() - octet_length(v_open::text);
  return jsonb_build_object('headRev', s.head_rev, 'eventNo', s.last_event, 'rightsVersion', who.rights, 'paused', s.paused_reason is not null, 'jobs', v_ended || v_open);
end $$;

-- ---------- the size of an answer ----------

-- A message has room for 1,048,576 bytes. What stands around a job in it needs far less than the rest.
create function private.most_bytes() returns integer
language sql immutable set search_path = '' as $$ select 1048576 - 4096 $$;

-- A job whose receipt is too large goes out without it, and says so.
create function private.that_fits(view jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when octet_length(view::text) <= private.most_bytes() then view else (view - 'receipt') || '{"receiptTooLarge": true}' end
$$;

-- Two callers get one machine. Only one of them is told to start it, and only that one's secret counts.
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
    perform private.no_such_shop();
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

-- The machine of a reservation, with its shop held. Null when there is no such reservation.
create or replace function private.hold_reservation(reservation uuid) returns private.machines
language plpgsql volatile set search_path = '' as $$
declare
  m private.machines;
begin
  perform from private.shops s where s.id = (select t.shop_id from private.machines t where t.reservation_id = reservation) for update;
  select * into m from private.machines t where t.reservation_id = reservation;
  if not found then
    perform private.refuse(410, 'gone', 'nobody reserved this machine');
  end if;
  return m;
end $$;

-- ---------- jobs that the database writes ----------

-- The device that this session named in its last entry, or the number of the session itself. Never one that nobody has.
create function private.device_of(who private.caller) returns uuid
language sql stable set search_path = '' as $$
  select coalesce((select g.device_id from private.guest_sessions g where g.id = who.session_id),
                  (select ms.device_id from private.member_sessions ms where ms.id = who.session_id), who.session_id)
$$;

-- The phone sends only a number and what it wants. The line needs a whole CloudJob.
create or replace function private.new_request(s private.shops, who private.caller, id uuid, kind text, more jsonb) returns jsonb
language sql volatile set search_path = '' as $$
  select jsonb_build_object('id', new_request.id, 'shopId', s.id, 'placeVersion', s.place_version, 'place', 'cloud', 'kind', new_request.kind,
    'deviceId', private.device_of(who)) || more
$$;

-- A place in the line for the keyboard. The machine gives it when it is this one's turn and the person is still there.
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
  -- Without the number of a sign-in two phones of one person look like one, and both could type.
  if who.user_id is not null and not exists (select from private.member_sessions ms where ms.id = who.session_id and ms.sign_in <> '') then
    perform private.refuse(403, 'no_session', 'sign in again to use the keyboard');
  end if;
  j := private.asked_before(s.id, request_id, v_hash);
  if j.id is null then
    j := private.put_in_line(s, who, private.new_request(s, who, request_id, 'desk', jsonb_build_object('sessionId', private.session_of(who))), v_hash);
  end if;
  return private.job_view(j, who.role);
end $$;

grant execute on function public.shop_picture(uuid, integer, text, integer, uuid) to anon;
