-- What the Gatekeeper asks for. It starts and stops machines, and it speaks for a machine that is dead.

-- ---------- our own two Lambdas ----------

-- For our own setup, through the owner's login. The key itself stays in AWS.
create function private.put_caller(name text, key_hash text) returns void
language sql volatile set search_path = '' as $$
  insert into private.callers as c (name, key_hash) values (put_caller.name, decode(put_caller.key_hash, 'hex'))
  on conflict on constraint callers_pkey do update set key_hash = excluded.key_hash
$$;

create function private.only_caller(name text, key text) returns void
language plpgsql stable set search_path = '' as $$
begin
  perform private.only_post();
  if not exists (select from private.callers c where c.name = only_caller.name and c.key_hash = private.secret_hash(only_caller.key)) then
    perform private.refuse(403, 'not_you', 'this call is not for you');
  end if;
end $$;

-- ---------- the end of a guest shop ----------

-- True when the shop is over. Its open jobs end here, and nothing of them is published. The caller holds the shop.
create function private.is_over(s private.shops) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  j private.jobs;
begin
  if s.ends_at is null or s.ends_at > clock_timestamp() then
    return false;
  end if;
  for j in select * from private.jobs t where t.shop_id = s.id and t.state in ('waiting', 'typing', 'checking') order by t.seq loop
    perform private.end_attempt(j, 'shop_over');
    perform private.set_state(s.id, j.id, 'dropped', 'shop_over');
  end loop;
  return true;
end $$;

create function private.has_work(shop uuid) returns boolean
language sql stable set search_path = '' as $$
  select exists (select from private.jobs j where j.shop_id = shop and j.state in ('waiting', 'typing', 'checking'))
      or exists (select from private.previews p where p.shop_id = shop and p.state = 'asked' and p.ends_at > clock_timestamp())
$$;

-- ---------- the visitor at the door ----------

-- The old screen shows every box. Somebody who may not see one box may not see the screen.
create function private.sees_all(program text, who text) returns boolean
language sql stable set search_path = '' as $$
  select not exists (select from private.forms f cross join lateral jsonb_array_elements(f.form -> 'fields') x(f)
                      where f.program_id = program and f.version = private.newest_form(f.program_id, f.form_id) and x.f -> 'hiddenFor' ? who)
$$;

create function private.session_of(who private.caller) returns text
language sql immutable set search_path = '' as $$ select coalesce(who.session_id::text, who.user_id) $$;

-- The Gatekeeper asks this with the visitor's own sign-in or key, so it cannot open more than the visitor can.
create function public.may_open(shop_id uuid, guest_credential text default null) returns jsonb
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

-- ---------- one machine for each shop ----------

create function private.machine_view(m private.machines) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_strip_nulls(jsonb_build_object('reservationId', m.reservation_id, 'shopId', m.shop_id, 'fence', m.fence, 'state', m.state,
                                              'machineId', m.machine_id, 'url', m.url, 'startedAt', private.utc(m.started_at), 'readyAt', private.utc(m.ready_at)))
$$;

-- Two callers get one machine. Only one of them is told to start it, and only that one's secret counts.
create function public.reserve_machine(shop_id uuid, secret_hash text, caller_key text) returns jsonb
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
  if not found or private.is_over(s) then
    perform private.refuse(404, 'not_found', 'not found');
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
create function private.hold_reservation(reservation uuid) returns private.machines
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

-- `keep: false` tells the Gatekeeper to stop the machine that it has just started: somebody else has the shop now.
create function public.machine_started(reservation_id uuid, machine_id text, url text, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m private.machines;
begin
  perform private.only_caller('gatekeeper', caller_key);
  m := private.hold_reservation(machine_started.reservation_id);
  update private.machines t set machine_id = machine_started.machine_id, url = machine_started.url, started_at = coalesce(t.started_at, clock_timestamp()),
         state = case when t.state = 'reserved' then 'starting' else t.state end    -- it may have said "ready" already
   where t.reservation_id = m.reservation_id returning * into m;
  return private.machine_view(m) || jsonb_build_object('keep', m.state in ('starting', 'ready'));
end $$;

-- From here on it takes no new job. It may still finish the one it has.
create function public.machine_stopping(reservation_id uuid, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m private.machines;
begin
  perform private.only_caller('gatekeeper', caller_key);
  m := private.hold_reservation(machine_stopping.reservation_id);
  update private.machines t set state = 'stopping'
   where t.reservation_id = m.reservation_id and t.state in ('reserved', 'starting', 'ready') returning * into m;
  return jsonb_build_object('stopping', found);
end $$;

-- After AWS says that the machine is gone, or that it never started. A dead machine cannot report itself.
-- The job stays with the line, and the next machine takes it over. The third loss in a row sets it aside, also with a good check.
create function public.machine_lost(reservation_id uuid, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  m private.machines;
  j private.jobs;
  v_counted boolean := false;
begin
  perform private.only_caller('gatekeeper', caller_key);
  m := private.hold_reservation(machine_lost.reservation_id);
  update private.machines t set state = 'stopped', stopped_at = coalesce(t.stopped_at, clock_timestamp()) where t.reservation_id = m.reservation_id;
  select * into j from private.jobs t where t.shop_id = m.shop_id and t.fence = m.fence and t.state in ('typing', 'checking');
  if found then
    v_counted := private.end_attempt(j, 'machine_lost');
    if v_counted then
      j := private.count_loss(j);
    end if;
  end if;
  return jsonb_build_object('counted', v_counted, 'alarm', v_counted and j.state = 'set_aside', 'jobId', j.id, 'jobState', j.state);
end $$;

-- One more machine loss for this job. The caller has written the outcome of the try.
create function private.count_loss(j private.jobs) returns private.jobs
language plpgsql volatile set search_path = '' as $$
begin
  update private.jobs t set interruptions = t.interruptions + 1 where t.shop_id = j.shop_id and t.id = j.id returning * into strict j;
  if j.interruptions >= 3 then
    -- A machine that stops is never called a bad entry.
    return private.set_state(j.shop_id, j.id, 'set_aside', 'machine_stopped_3_times');
  end if;
  return j;
end $$;

-- For a wake or a cut, which must not start a new one.
create function public.present_machine(shop_id uuid, caller_key text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
begin
  perform private.only_caller('gatekeeper', caller_key);
  return (select private.machine_view(m) from private.machines m join private.shops s on s.id = m.shop_id and s.fence = m.fence
           where s.id = present_machine.shop_id);
end $$;

grant execute on function public.may_open(uuid, text) to anon, authenticated;
grant execute on function public.reserve_machine(uuid, text, text), public.machine_started(uuid, text, text, text), public.machine_stopping(uuid, text),
  public.machine_lost(uuid, text), public.present_machine(uuid, text) to service_role;
